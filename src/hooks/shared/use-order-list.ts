import { useState } from 'react';
import type { Order, Page } from '@/types/models';
import { periodWindow } from '@/domain/home-orders';
import { ALL_CREATORS, creatorQueryParams, type CreatorFilter } from '@/domain/order-creator';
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
  const [creator, setCreator] = useState<CreatorFilter>(ALL_CREATORS);
  const window = range ? periodWindow({ kind: 'range', ...range }) : null;
  // The server filters by FromDate/ToDate and by the creating employee, so both are in the key.
  const result = useQuery(
    orderFeedKey(
      userData?.userId,
      window?.from && window.to ? { from: window.from, to: window.to } : null,
      creator,
    ),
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
    creator,
    setCreator,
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

/** "userId|from|to|creatorParams": the orderFeed query reads the filters back from this key. */
export function orderFeedKey(
  userId: unknown,
  window: { from: string; to: string } | null,
  creator: CreatorFilter = ALL_CREATORS,
) {
  const params = new URLSearchParams(creatorQueryParams(creator)).toString();
  const parts = [String(userId ?? ''), window?.from ?? '', window?.to ?? '', params];
  while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
  return parts.join('|');
}
