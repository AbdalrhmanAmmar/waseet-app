import { useState } from 'react';
import type { Order, Page } from '@/types/models';
import { periodWindow } from '@/domain/home-orders';
import { useSession } from './use-session';
type QueryHook = (key: string) => {
  data?: { pages: Page<Order>[] };
  isFetching: boolean;
  isLoading: boolean;
  error?: unknown;
  refetch: () => unknown;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
};
/** A from–to filter on the order's creation day (local calendar days as YYYY-MM-DD). */
export type OrderDateRange = { from: string; to: string };
export function useOrderList(useQuery: QueryHook) {
  const { userData } = useSession();
  const [range, setRange] = useState<OrderDateRange | null>(null);
  const window = range ? periodWindow({ kind: 'range', ...range }) : null;
  // The server filters by FromDate/ToDate, so the range is part of the cache key.
  const result = useQuery(
    String(userData?.userId ?? '') +
      (window?.from && window.to ? `|${window.from}|${window.to}` : ''),
  );
  const orders = [
    ...new Map(
      (result.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [
        String(item.orderId),
        item,
      ]),
    ).values(),
  ];
  return {
    orders,
    range,
    setRange,
    hasMore: result.hasNextPage,
    error: result.error,
    loading: result.isLoading,
    fetching: result.isFetching,
    refresh: () => {
      result.refetch();
    },
    loadMore: () => {
      if (!result.isFetching && result.hasNextPage) result.fetchNextPage();
    },
  };
}
