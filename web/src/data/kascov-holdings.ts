// Live token cells from kascov.io, used only as candidates.
//
// The KOB indexer learns a holding from the transaction that created it. A holding created before
// the indexer started, and not moved since, is absent from `GET /v1/token-utxos`. kascov keeps the
// full token history and can name those cells. Its answer is never trusted: the tracker derives
// the P2SH from the claimed state under a pinned program and keeps the cell only when the node
// holds that outpoint under the token's covenant id.
import { TOKEN_PROGRAMS, type TokenProgram } from '../kob/programs.generated';
import { familyOfProgram } from '../kob/token-state';
import type { Hex, TokenState } from '../kob/types';
import { DEFAULT_BASE, kascovNetwork, type KascovNetwork } from './kascov';

const HEX32 = /^[0-9a-f]{64}$/;
const HEX66 = /^[0-9a-f]{66}$/;
const DEC = /^\d+$/;
const OUTPOINT = /^([0-9a-f]{64}):(\d+)$/;
const TRAILING_SLASHES = /\/+$/;
const TIMEOUT_MS = 8_000;
const CELL_LIMIT = 200;

export interface HoldingCandidate {
  transactionId: Hex;
  index: number;
  tokenCovId: Hex;
  program: TokenProgram;
  state: TokenState;
  carrier: string;
}

export interface KascovHoldings {
  /** Cells of one token owned by `pubkey`. `program` is the program the ticket will spend. */
  forToken(pubkey: Hex, token: { covenantId: Hex; program: TokenProgram }): Promise<HoldingCandidate[]>;
  /** Every cell kascov lists for this key, of any token. */
  forOwner(pubkey: Hex): Promise<HoldingCandidate[]>;
}

export interface KascovHoldingsOptions {
  network: string;
  base?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const programsForHash = (hash: string): TokenProgram[] => TOKEN_PROGRAMS.filter((p) => p.templateHash === hash).map((p) => p.name);

const programsForFamily = (family: 'kcc20' | 'kron'): TokenProgram[] => TOKEN_PROGRAMS.filter((p) => p.codec === family).map((p) => p.name);

function hexOf(v: unknown, n: number): string | null {
  return typeof v === 'string' && v.length === n && /^[0-9a-f]+$/.test(v) ? v : null;
}

function amountOf(cell: Record<string, unknown>): string | null {
  const raw = typeof cell.amount_str === 'string' ? cell.amount_str : typeof cell.amount === 'number' && Number.isSafeInteger(cell.amount) ? String(cell.amount) : null;
  return raw && DEC.test(raw) ? raw : null;
}

function outpointOf(cell: Record<string, unknown>): { transactionId: Hex; index: number } | null {
  if (typeof cell.outpoint !== 'string') return null;
  const m = OUTPOINT.exec(cell.outpoint);
  if (!m) return null;
  const index = Number(m[2]);
  if (!Number.isInteger(index) || index < 0 || index > 0xffff_ffff) return null;
  return { transactionId: m[1]!, index };
}

function carrierOf(cell: Record<string, unknown>): string {
  const v = cell.value_sompi;
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v === 'string' && DEC.test(v)) return v;
  return '0';
}

/** The owner key inside kascov's `identifier_type || owner_identifier`, when it is this wallet. */
function ownerKey(owner: unknown, pubkey: string): { kind: number; key: string } | null {
  if (typeof owner !== 'string' || !HEX66.test(owner)) return null;
  const kind = Number.parseInt(owner.slice(0, 2), 16);
  const key = owner.slice(2);
  if (!Number.isInteger(kind) || key !== pubkey) return null;
  return { kind, key };
}

function kcc20State(cell: Record<string, unknown>, pubkey: string): TokenState | null {
  const owned = ownerKey(cell.owner, pubkey);
  const amount = amountOf(cell);
  if (!owned || owned.kind !== 0 || !amount || cell.is_minter === true) return null;
  const scheme = typeof cell.owner_scheme === 'string' ? Number.parseInt(cell.owner_scheme, 16) : cell.owner_scheme;
  if (scheme !== 0) return null;
  const borrow = typeof cell.borrow_scheme === 'string' ? Number.parseInt(cell.borrow_scheme, 16) : cell.borrow_scheme;
  const guard = hexOf(cell.borrow_guard, 64) ?? '00'.repeat(32);
  const ext = hexOf(cell.extension_commitment, 64) ?? hexOf(cell.class, 64);
  if (!ext || (borrow !== 0 && borrow !== 1)) return null;
  return { amount, owner: owned.key, owner_scheme: 0, borrow_scheme: borrow as 0 | 1, borrow_guard: guard, extension_commitment: ext };
}

function kronState(cell: Record<string, unknown>, pubkey: string): TokenState | null {
  const owned = ownerKey(cell.owner, pubkey);
  const amount = amountOf(cell);
  if (!owned || !amount || cell.is_minter === true) return null;
  // 0 is a pubkey holding, 3 is address presence. Both can belong to this key. Custody (2) cannot.
  if (owned.kind !== 0 && owned.kind !== 3) return null;
  const idType = typeof cell.identifier_type === 'string' ? Number.parseInt(cell.identifier_type, 16) : cell.identifier_type;
  if (idType !== owned.kind) return null;
  return { amount, owner: owned.key, id_type: owned.kind, is_minter: 0 };
}

function programsOfToken(doc: unknown, family: 'kcc20' | 'kron'): TokenProgram[] {
  const token = doc && typeof doc === 'object' ? (doc as { token?: unknown }).token : null;
  const standard = token && typeof token === 'object' ? (token as { standard?: unknown }).standard : null;
  const view = standard && typeof standard === 'object' ? (standard as { view_template_hash?: unknown }).view_template_hash : null;
  const hash = typeof view === 'string' ? view.toLowerCase() : '';
  const matched = HEX32.test(hash) ? programsForHash(hash).filter((p) => familyOfProgram(p) === family) : [];
  return matched.length ? matched : programsForFamily(family);
}

export function createKascovHoldings(o: KascovHoldingsOptions): KascovHoldings | null {
  const network = kascovNetwork(o.network);
  const base = (o.base ?? DEFAULT_BASE).replace(TRAILING_SLASHES, '');
  if (!network || base === '') return null;
  const fetchFn = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const timeoutMs = o.timeoutMs ?? TIMEOUT_MS;
  const tokenCache = new Map<string, Promise<unknown>>();

  async function get(path: string): Promise<unknown> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetchFn(`${base}/${network}${path}`, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function tokenDoc(covenantId: string): Promise<unknown> {
    const hit = tokenCache.get(covenantId);
    if (hit) return hit;
    const pending = get(`/token/${covenantId}`);
    tokenCache.set(covenantId, pending);
    return pending;
  }

  async function cells(covenantId: string, owner: string): Promise<Record<string, unknown>[]> {
    const doc = await get(`/token/${covenantId}/cells?owner=${owner}&limit=${CELL_LIMIT}`);
    const list = doc && typeof doc === 'object' ? (doc as { cells?: unknown }).cells : null;
    if (!Array.isArray(list)) return [];
    return list.filter((c): c is Record<string, unknown> => !!c && typeof c === 'object');
  }

  async function candidates(pubkey: string, covenantId: string, family: 'kcc20' | 'kron', programs: readonly TokenProgram[], owners: readonly string[]): Promise<HoldingCandidate[]> {
    const out: HoldingCandidate[] = [];
    for (const owner of owners) {
      for (const cell of await cells(covenantId, owner)) {
        const at = outpointOf(cell);
        const state = family === 'kron' ? kronState(cell, pubkey) : kcc20State(cell, pubkey);
        if (!at || !state) continue;
        for (const program of programs) {
          if (familyOfProgram(program) !== family) continue;
          out.push({ transactionId: at.transactionId, index: at.index, tokenCovId: covenantId, program, state, carrier: carrierOf(cell) });
        }
      }
    }
    return out;
  }

  return {
    async forToken(pubkey, token) {
      const me = pubkey.toLowerCase();
      const id = token.covenantId.toLowerCase();
      if (!HEX32.test(me) || !HEX32.test(id)) return [];
      const family = familyOfProgram(token.program);
      const owners = family === 'kron' ? [`00${me}`, `03${me}`] : [`00${me}`];
      return candidates(me, id, family, [token.program], owners);
    },
    async forOwner(pubkey) {
      const me = pubkey.toLowerCase();
      if (!HEX32.test(me)) return [];
      const ids: string[] = [];
      let path = `/addr/${me}.json`;
      for (let page = 0; page < 5; page++) {
        const doc = await get(path);
        if (!doc || typeof doc !== 'object') break;
        const body = doc as { pubkey?: unknown; token_holdings?: unknown; next_before_token?: unknown };
        if (typeof body.pubkey === 'string' && body.pubkey.toLowerCase() !== me) return [];
        if (Array.isArray(body.token_holdings)) {
          for (const row of body.token_holdings) {
            const id = row && typeof row === 'object' ? (row as { token_id?: unknown }).token_id : null;
            if (typeof id === 'string' && HEX32.test(id.toLowerCase()) && !ids.includes(id.toLowerCase())) ids.push(id.toLowerCase());
          }
        }
        if (typeof body.next_before_token !== 'string' || !HEX32.test(body.next_before_token.toLowerCase())) break;
        path = `/addr/${me}.json?before_token=${body.next_before_token.toLowerCase()}`;
      }
      const out: HoldingCandidate[] = [];
      for (const id of ids) {
        const doc = await tokenDoc(id);
        const layout = doc && typeof doc === 'object' ? (doc as { token?: { layout?: unknown } }).token?.layout : null;
        const family: 'kcc20' | 'kron' = layout === 'kcc20-46' ? 'kron' : 'kcc20';
        const owners = family === 'kron' ? [`00${me}`, `03${me}`] : [`00${me}`];
        out.push(...(await candidates(me, id, family, programsOfToken(doc, family), owners)));
      }
      return out;
    },
  };
}
