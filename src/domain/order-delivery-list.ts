import { hasReference } from './external-order-policy';
import type { Order, DeliveryArea } from '@/types/models';
import { deliveryMode, normalizeStatus, type DeliveryMode } from './order-workflow';
import { orderStatusPresentation } from './order-status-presentation';
import { isAlBashaOrder } from './order-carrier';
/** The list tabs: everything, internal delivery, Zuhal ("external") or Al Basha. */
export type DeliveryFilter = 'all' | 'internal' | 'external' | 'albasha';
export function resolveDeliveryMode(order: Order, areas: DeliveryArea[]): DeliveryMode {
  if (hasReference(order.oliveryOrderId) || hasReference(order.oliverySequence)) return 'external';
  // An order Al Basha carries is external whatever its area says.
  if (isAlBashaOrder(order)) return 'external';
  const stored = order.deliveryMode?.trim().toLowerCase();
  return stored === 'internal' || stored === 'external'
    ? stored
    : deliveryMode(order.customerArea, areas);
}
/** Which tab an order belongs to, or null while its delivery type is unknown. */
export function deliveryTab(
  order: Order,
  areas: DeliveryArea[],
): Exclude<DeliveryFilter, 'all'> | null {
  const mode = resolveDeliveryMode(order, areas);
  if (mode === 'internal') return 'internal';
  if (mode !== 'external') return null;
  return isAlBashaOrder(order) ? 'albasha' : 'external';
}
/** Al Basha's own wording, as seen on the loaded orders (it has no fixed catalog). */
export function alBashaStatuses(orders: Order[]): string[] {
  const seen = new Map<string, string>();
  for (const order of orders) {
    const text = isAlBashaOrder(order) ? order.alBashaStatus?.trim() : '';
    if (text && !seen.has(normalizeStatus(text))) seen.set(normalizeStatus(text), text);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'ar'));
}
/**
 * The tab, then its status filters: the carrier's status (Zuhal's catalog, or Al Basha's own
 * wording) and the order's status inside Waseet. Internal and "all" filter the order status.
 */
export function filterByDelivery(
  orders: Order[],
  areas: DeliveryArea[],
  mode: DeliveryFilter,
  statuses: string[],
  localStatuses: string[] = [],
) {
  const matches = (selected: string[], value: string | null | undefined, source: DeliveryMode) =>
    !selected.length ||
    selected.some(
      (code) =>
        code === value ||
        orderStatusPresentation(code, source).label ===
          orderStatusPresentation(value, source).label,
    );
  return orders.filter((order) => {
    if (mode !== 'all' && mode !== deliveryTab(order, areas)) return false;
    const carrierMatches =
      mode === 'albasha'
        ? !statuses.length ||
          statuses.some(
            (text) => normalizeStatus(text) === normalizeStatus(order.alBashaStatus ?? ''),
          )
        : matches(
            statuses,
            mode === 'external' ? order.oliveryStatus : order.status,
            mode === 'external' ? 'external' : 'internal',
          );
    return carrierMatches && matches(localStatuses, order.status, 'internal');
  });
}
