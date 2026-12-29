import type { Order } from '@/types/models';
import { optionalPrice } from './product-details';
import { normalizeStatus, terminalStatus, type DeliveryMode } from './order-workflow';
import { orderStatusPresentation, type OrderTone } from './order-status-presentation';
import { carrierReference, isAlBashaOrder, CARRIER_NAMES } from './order-carrier';
import { externalTargets, externalTerminal } from './external-order-policy';
import { internalTargets, isReturnOrder, type OrderActor } from './internal-order-policy';

// The order list card: money, status, and whether an order belongs in the archive.

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Delivery fee, the amount collected from the customer (the recorded order total) and the net
 * collection (total minus the fee). A return has no collection: only its recorded value.
 */
export function orderMoney(order: Pick<Order, 'deliveryFee' | 'orderTotalUSD' | 'orderType'>) {
  const total = optionalPrice(order.orderTotalUSD);
  if (isReturnOrder(order)) return { returning: true as const, fee: null, total, net: null };
  const fee = optionalPrice(order.deliveryFee);
  return {
    returning: false as const,
    fee,
    total,
    net: total != null && fee != null && total >= fee ? round(total - fee) : null,
  };
}

/** The coloured badge (the order status in Waseet) and, for a carrier's order, its own status. */
export function orderCardStatus(order: Order, mode: DeliveryMode) {
  const own = orderStatusPresentation(order.status, 'internal');
  const badge: { label: string; tone: OrderTone } = order.status?.trim()
    ? own
    : { label: 'غير متاحة', tone: 'neutral' };
  if (mode !== 'external') return { badge, carrier: null };
  const alBasha = isAlBashaOrder(order);
  const raw = alBasha ? order.alBashaStatus : order.oliveryStatus;
  return {
    badge,
    carrier: {
      name: CARRIER_NAMES[alBasha ? 'albasha' : 'olivery'],
      // Al Basha reports in its own words; Zuhal's codes have Arabic labels.
      label: raw?.trim()
        ? alBasha
          ? raw.trim()
          : orderStatusPresentation(raw, 'external').label
        : 'غير متاحة حاليًا',
    },
  };
}

/** The shipment number with its carrier, for the copy row (external orders only). */
export const orderShipment = (order: Order, mode: DeliveryMode) =>
  mode === 'external' ? carrierReference(order) : null;

// Statuses after which an order needs nothing more, unless the viewer can still act on it.
const FINISHED = [
  'completed',
  'cancelled',
  'canceled',
  'closed',
  'completedreturn',
  'completedreturned',
];

/**
 * Archived: a finished order the viewer can no longer act on. A cancelled order management may
 * still reopen (or a completed return it may still cancel) stays in its normal list.
 */
export function orderArchived(
  order: Order,
  mode: DeliveryMode,
  actor: OrderActor | null,
  /** The server's status catalog: decides for an order whose delivery type is unknown. */
  catalog?: { status: string; isTerminal: boolean }[],
) {
  const finished =
    FINISHED.includes(normalizeStatus(order.status)) ||
    (mode === 'external' && externalTerminal(order)) ||
    (mode === 'unknown' && !!catalog && terminalStatus(order.status, catalog));
  if (!finished) return false;
  const targets =
    mode === 'internal'
      ? internalTargets(order, actor, mode)
      : mode === 'external'
        ? externalTargets(order, actor, mode)
        : [];
  return targets.length === 0;
}

/** Plain text for "copy order details": what a courier or the customer needs, line by line. */
export function orderCopyText(order: Order, mode: DeliveryMode) {
  const shipment = orderShipment(order, mode);
  const money = orderMoney(order);
  const amount = (value: number | null) => (value == null ? null : `${value} USD`);
  return [
    `طلب #${order.orderId}`,
    shipment && `رقم الشحنة (${shipment.name}): ${shipment.reference}`,
    order.customerName && `العميل: ${order.customerName}`,
    order.customerMobile && `الهاتف: ${order.customerMobile}`,
    order.secondCustomerPhone?.trim() && `هاتف آخر: ${order.secondCustomerPhone.trim()}`,
    [order.customerArea, order.customerAddress].filter((v) => v?.trim()).join(' - ') &&
      `العنوان: ${[order.customerArea, order.customerAddress].filter((v) => v?.trim()).join(' - ')}`,
    money.returning
      ? amount(money.total) && `قيمة المرتجع: ${amount(money.total)}`
      : amount(money.total) && `إجمالي التحصيل: ${amount(money.total)}`,
    order.note?.trim() && `ملاحظة: ${order.note.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}
