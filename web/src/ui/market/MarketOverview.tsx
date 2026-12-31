import { usdText, type Rate } from '../../app/fiat';
import type { IndexerTokenView } from '../../data/indexer-types';
import { t } from '../../i18n';
import { booksNow } from '../activity/summary-model';
import { KASPA_ICON_PATH } from '../shell/kaspa-icon';
import { OPEN_COUNT_CAP } from './market-list';

type Counts = Pick<IndexerTokenView, 'open_bids' | 'open_asks'>;
type Tokens = IndexerTokenView[] & { truncated?: true };

/** These are the indexer's listed KAS orders, independent of search, paging and wallet filters. */
export function orderCounts(tokens: Tokens | null | undefined) {
  if (!tokens) return null;
  const books = booksNow(tokens, []);
  const display = (key: keyof Counts, total: number) => {
    if (!tokens.every((v) => Number.isSafeInteger(v[key]) && v[key] >= 0)) return null;
    const capped = tokens.truncated || tokens.some((v) => v[key] >= OPEN_COUNT_CAP);
    return total.toLocaleString('en-US') + (capped ? '+' : '');
  };
  return { bids: display('open_bids', books.bids), asks: display('open_asks', books.asks) };
}

/** A decorative isometric block diagram. It carries no price or volume information. */
function BlockArtwork() {
  return (
    <svg class="markets-art" aria-hidden="true" focusable="false" viewBox="0 0 560 190" fill="none">
      <defs>
        <pattern id="mk-grid" width="84" height="44" patternUnits="userSpaceOnUse">
          <path d="M0 0 84 44M84 0 0 44" stroke="currentColor" stroke-opacity=".16" stroke-width=".8" />
          <circle cx="42" cy="22" r="1.6" fill="currentColor" opacity=".5" />
        </pattern>
        <linearGradient id="mk-face" x2="1" y2="1">
          <stop stop-color="#137d85" /><stop offset=".5" stop-color="#2dc0ab" /><stop offset="1" stop-color="#9effd6" />
        </linearGradient>
        <linearGradient id="mk-edge">
          <stop stop-color="#37d6bf" /><stop offset=".49" stop-color="#10616a" /><stop offset=".51" stop-color="#1c968b" /><stop offset="1" stop-color="#78f7d1" />
        </linearGradient>
        <g id="mk-block" stroke="#8cf5db" stroke-width="1.2" stroke-linejoin="round">
          <path d="M-79 0v15q0 4 6 7l65 34q8 4 16 0l65-34q6-3 6-7V0" fill="url(#mk-edge)" />
          <path d="M-74 -5 -8 -39Q0 -43 8 -39L74 -5Q84 0 74 5L8 39Q0 43 -8 39L-74 5Q-84 0 -74 -5Z" fill="url(#mk-face)" />
          <path d="M0 41v16" stroke-opacity=".6" />
        </g>
        <g id="mk-node"><circle r="7" fill="currentColor" opacity=".18" /><circle r="2.6" fill="currentColor" /></g>
      </defs>
      <path d="M0 0h560v190H0z" fill="url(#mk-grid)" />
      <g stroke="currentColor" stroke-width="1.15" stroke-linejoin="round">
        <path d="M0 132 126 66 252 132 420 44 546 110 588 88M84 176 252 88 420 176 546 110M42 22 126 66 252 0M420 44 504 0" opacity=".48" />
        <path d="M0 88 84 132 252 44 420 132 546 66M126 198 336 88 504 176" stroke-dasharray="3 5" opacity=".85" />
      </g>
      {[[84,132],[126,66],[252,44],[252,132],[420,44],[420,176],[504,176],[546,110]].map(([x,y]) =>
        <use key={x + '-' + y} href="#mk-node" x={x} y={y} />)}
      <use href="#mk-block" transform="translate(168 88) scale(.32)" opacity=".48" />
      <use href="#mk-block" transform="translate(462 110) scale(.42)" opacity=".58" />
      <use href="#mk-block" transform="translate(336 114)" opacity=".32" />
      <use href="#mk-block" transform="translate(336 91)" opacity=".65" />
      <use href="#mk-block" transform="translate(336 68)" />
      <path d={KASPA_ICON_PATH} transform="translate(336 68) scale(.65 .34) rotate(-36) translate(-98.52 -98.43)" fill="#053f40" />
    </svg>
  );
}

export function MarketOverview({ tokens, rate }: { tokens: Tokens | null | undefined; rate: Rate | null }) {
  const counts = orderCounts(tokens);
  const price = rate && usdText(rate);
  return (
    <div class="markets-intro" data-testid="market-overview">
      <BlockArtwork />
      <h1>{t('market.overview.title')}</h1>
      <dl>
        <div title={t('market.overview.rateHint')}>
          <dt><svg viewBox="41 41 115 115" width="15" height="15" fill="currentColor" aria-hidden="true"><path d={KASPA_ICON_PATH} /></svg>{t('market.overview.rate')}</dt>
          <dd>{price ?? '\u2013'}</dd>
        </div>
        <div><dt>{t('market.overview.bids')}</dt><dd>{counts?.bids ?? '\u2013'}</dd></div>
        <div><dt>{t('market.overview.asks')}</dt><dd>{counts?.asks ?? '\u2013'}</dd></div>
      </dl>
    </div>
  );
}
