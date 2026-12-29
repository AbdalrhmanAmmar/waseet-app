import { useState } from 'react';
import type { Order } from '@/types/models';
import { useSession } from './use-session';
import { useOrderDeliveryFilters } from './use-order-delivery-filters';
import { resolveDeliveryMode } from '@/domain/order-delivery-list';
import { orderArchived } from '@/domain/order-card';
import { actorFromUser } from '@/domain/internal-order-policy';
import { filterOrders, type OrderStatusDefinition } from '@/domain/order-workspace';

/**
 * The order list's browsing state on top of the loaded orders: delivery tab and statuses, a
 * search, and the archive switch (finished orders the viewer can no longer act on).
 */
export function useOrderBrowse(orders: Order[], catalog?: OrderStatusDefinition[]) {
  const { userData } = useSession();
  const actor = actorFromUser(userData);
  const delivery = useOrderDeliveryFilters(orders);
  const [search, setSearch] = useState('');
  const [archive, setArchive] = useState(false);
  const modeOf = (order: Order) => resolveDeliveryMode(order, delivery.areas);
  const archived = (order: Order) => orderArchived(order, modeOf(order), actor, catalog);
  const visible = filterOrders(delivery.orders, search, '', catalog).filter(
    (order) => archived(order) === archive,
  );
  return {
    delivery,
    search,
    setSearch,
    archive,
    setArchive,
    /** The orders to show: filtered, searched, and on the chosen side of the archive. */
    orders: visible,
    /** Loaded orders that still need something (outside the archive), whatever the filters. */
    followUp: orders.filter((order) => !archived(order)).length,
    modeOf,
    /** Finished with nothing left for this viewer to do. */
    archived,
    /** Filters set in the filter sheet (delivery tab and statuses), for the badge. */
    filterCount:
      (delivery.mode !== 'all' ? 1 : 0) + delivery.statuses.length + delivery.localStatuses.length,
    clear: () => {
      setSearch('');
      setArchive(false);
      delivery.clear();
    },
  };
}
