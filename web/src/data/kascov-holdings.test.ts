import { describe, expect, it } from 'vitest';
import { createKascovHoldings } from './kascov-holdings';

const PK = '34ec5f96a8a905c0809d453c7a1d3abfd010df6a850721a8a20cd576dbaeea84';
const NACHO = '41d44970ba6307bcec418f677fd253778d0ffa47750d179dff647061aa6c0d40';
const KRON = '7a98370c0d6b037c28089d7b77cd8229120804cb416ef592ddb99e23820544e4';
const TX = 'ec50e39a48b61ea9a371a9b1842aa604701a3eae6ebebc1b1d5c5f134b823a33';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('createKascovHoldings', () => {
  it('turns a key-owned KCC-20 cell into a candidate of the ticket program', async () => {
    const holdings = createKascovHoldings({
      network: 'mainnet',
      fetch: async (url) => {
        expect(String(url)).toContain(`/token/${NACHO}/cells?owner=00${PK}`);
        return json({
          cells: [{
            outpoint: `${TX}:0`,
            owner: `00${PK}`,
            owner_scheme: '00',
            amount_str: '1078173579498506',
            borrow_scheme: '00',
            borrow_guard: '00'.repeat(32),
            extension_commitment: '00'.repeat(32),
            value_sompi: 1080000000,
            is_minter: false,
          }],
        });
      },
    });
    const got = await holdings!.forToken(PK, { covenantId: NACHO, program: 'KCC20PublicMint' });
    expect(got).toEqual([{
      transactionId: TX,
      index: 0,
      tokenCovId: NACHO,
      program: 'KCC20PublicMint',
      state: { amount: '1078173579498506', owner: PK, owner_scheme: 0, borrow_scheme: 0, borrow_guard: '00'.repeat(32), extension_commitment: '00'.repeat(32) },
      carrier: '1080000000',
    }]);
  });

  it('asks for both KRON key forms and drops a cell of another owner', async () => {
    const seen: string[] = [];
    const holdings = createKascovHoldings({
      network: 'mainnet',
      fetch: async (url) => {
        seen.push(String(url));
        const owner = new URL(String(url)).searchParams.get('owner');
        if (owner === `03${PK}`) {
          return json({ cells: [{ outpoint: `${TX}:2`, owner: `03${PK}`, identifier_type: '03', amount: 40, is_minter: false, value_sompi: 50000000 }] });
        }
        return json({ cells: [{ outpoint: `${'ab'.repeat(32)}:0`, owner: `03${'11'.repeat(32)}`, identifier_type: '03', amount: 9, is_minter: false }] });
      },
    });
    const got = await holdings!.forToken(PK, { covenantId: KRON, program: 'KronToken2433' });
    expect(seen.some((u) => u.includes(`owner=00${PK}`))).toBe(true);
    expect(seen.some((u) => u.includes(`owner=03${PK}`))).toBe(true);
    expect(got).toHaveLength(1);
    expect(got[0]!.state).toEqual({ amount: '40', owner: PK, id_type: 3, is_minter: 0 });
  });

  it('lists every token the address document names, and ignores a document of another key', async () => {
    const holdings = createKascovHoldings({
      network: 'mainnet',
      fetch: async (url) => {
        const u = String(url);
        if (u.endsWith(`/addr/${PK}.json`)) return json({ pubkey: PK, token_holdings: [{ token_id: NACHO }] });
        if (u.endsWith(`/token/${NACHO}`)) return json({ token: { layout: 'kcc0020-112', standard: { view_template_hash: '734850b0af0aeef49f009167bf9ddd238fd8c5cdbe214234f97181ac6f5cc498' } } });
        if (u.includes(`/token/${NACHO}/cells`)) {
          return json({ cells: [{ outpoint: `${TX}:0`, owner: `00${PK}`, owner_scheme: 0, amount_str: '5', borrow_scheme: 0, borrow_guard: '00'.repeat(32), extension_commitment: '00'.repeat(32), value_sompi: 1 }] });
        }
        return json({}, 404);
      },
    });
    const got = await holdings!.forOwner(PK);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ tokenCovId: NACHO, program: 'KCC20PublicMint', state: { amount: '5', owner: PK } });

    const other = createKascovHoldings({
      network: 'mainnet',
      fetch: async () => json({ pubkey: '11'.repeat(32), token_holdings: [{ token_id: NACHO }] }),
    });
    expect(await other!.forOwner(PK)).toEqual([]);
  });

  it('is off when the names URL is empty or the network is not one kascov serves', () => {
    expect(createKascovHoldings({ network: 'mainnet', base: '' })).toBeNull();
    expect(createKascovHoldings({ network: 'simnet' })).toBeNull();
  });
});
