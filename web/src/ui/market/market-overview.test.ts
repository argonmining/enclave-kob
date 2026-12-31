import { describe, expect, it } from 'vitest';
import type { IndexerTokenView } from '../../data/indexer-types';
import { orderCounts } from './MarketOverview';
import { OPEN_COUNT_CAP } from './market-list';

const book = (open_bids: number, open_asks: number) => ({ open_bids, open_asks } as IndexerTokenView);

describe('market overview', () => {
  it('distinguishes an unavailable book from an empty one', () => {
    expect(orderCounts(undefined)).toBeNull();
    expect(orderCounts(null)).toBeNull();
    expect(orderCounts([])).toEqual({ bids: '0', asks: '0' });
    expect(orderCounts([book(0, NaN)])).toEqual({ bids: '0', asks: null });
  });

  it('reports only lower bounds for capped or incomplete data', () => {
    const books = [book(OPEN_COUNT_CAP, 3), book(2, 1)];
    expect(orderCounts(books)).toEqual({ bids: '1,402+', asks: '4' });
    expect(orderCounts(Object.assign(books, { truncated: true as const }))).toEqual({ bids: '1,402+', asks: '4+' });
  });
});
