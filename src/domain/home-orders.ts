import type { Order } from '@/types/models';
import { shipmentCode } from './external-order-policy';
import { isAlBashaOrder } from './order-carrier';
import { normalizeStatus } from './order-workflow';
export function periodBounds(days: number, now = new Date()) {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - days + 1);
  const to = new Date(now);
  to.setHours(23, 59, 59, 999);
  return { from: from.toISOString(), to: to.toISOString() };
}
// The home summary covers a rolling window (last 7/30 days) or an explicit from–to range.
// Range days are local calendar days written as YYYY-MM-DD.
// "all" is the default: every order of the account, so the totals match the dashboard.
export type HomePeriod =
  { kind: 'all' } | { kind: 'days'; days: 7 | 30 } | { kind: 'range'; from: string; to: string };
// With no period there is no natural chart width, so the chart shows the latest month.
export const ALL_TIME_CHART_DAYS = 30;
// 50 pages x 100 orders is the most the summary downloads; three months keeps that realistic.
export const MAX_RANGE_DAYS = 92;
export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export function parseDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dayKey(date) === value ? date : null;
}
export const daysBetween = (from: Date, to: Date) =>
  Math.round(
    (new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime() -
      new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) /
      86400000,
  ) + 1;
export function rangeError(from: string, to: string, now = new Date()): string | null {
  const start = parseDay(from),
    end = parseDay(to);
  if (!start || !end) return 'اختر تاريخ البداية والنهاية.';
  if (end < start) return 'تاريخ النهاية يجب ألا يسبق تاريخ البداية.';
  if (dayKey(end) > dayKey(now)) return 'لا يمكن اختيار تاريخ في المستقبل.';
  if (daysBetween(start, end) > MAX_RANGE_DAYS)
    return `أقصى فترة ${MAX_RANGE_DAYS} يومًا. اختر فترة أقصر.`;
  return null;
}
/** ISO bounds (local start/end of day) and the number of calendar days a period covers. */
/**
 * What to ask the server for (`from`/`to`, absent for all orders) and what the chart draws
 * (`chartFrom` + `days` calendar days).
 */
export function periodWindow(
  period: HomePeriod,
  now = new Date(),
): { from?: string; to?: string; chartFrom: string; days: number } {
  if (period.kind === 'all')
    return { chartFrom: periodBounds(ALL_TIME_CHART_DAYS, now).from, days: ALL_TIME_CHART_DAYS };
  if (period.kind === 'days') {
    const bounds = periodBounds(period.days, now);
    return { ...bounds, chartFrom: bounds.from, days: period.days };
  }
  const start = parseDay(period.from) ?? now,
    end = parseDay(period.to) ?? now;
  const to = new Date(end);
  to.setHours(23, 59, 59, 999);
  const from = start.toISOString();
  return { from, to: to.toISOString(), chartFrom: from, days: daysBetween(start, end) };
}
/** Orders created inside the chart's days; all-time data reaches far beyond them. */
export function ordersWithin(orders: Order[], from: string, days: number) {
  const start = new Date(from).getTime();
  const end = new Date(from);
  end.setDate(end.getDate() + days);
  return orders.filter((order) => {
    const created = new Date(order.createdAt ?? '').getTime();
    return Number.isFinite(created) && created >= start && created < end.getTime();
  });
}
const shortDay = (value: string) =>
  parseDay(value)?.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) ?? value;
export function periodLabel(period: HomePeriod) {
  if (period.kind === 'all') return 'كل الفترات';
  if (period.kind === 'days') return period.days === 7 ? 'آخر 7 أيام' : 'آخر 30 يومًا';
  return period.from === period.to
    ? shortDay(period.from)
    : `من ${shortDay(period.from)} إلى ${shortDay(period.to)}`;
}
export function dailyOrders(orders: Order[], from: string, days: number) {
  const start = new Date(from);
  const buckets = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    return { date, key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`, count: 0 };
  });
  for (const order of orders) {
    const date = new Date(order.createdAt ?? '');
    if (!Number.isFinite(date.getTime())) throw new Error('تواريخ بعض الطلبات غير متاحة');
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const bucket = buckets.find((row) => row.key === key);
    if (!bucket) throw new Error('استجابة الطلبات لا تطابق الفترة المطلوبة');
    bucket.count++;
  }
  return buckets;
}
// Analytics must never infer completeness from one page or silently discard duplicates.
export function orderPage(raw: any) {
  const body = raw?.data ?? raw;
  if (
    !body ||
    !Array.isArray(body.items) ||
    !Number.isInteger(body.totalCount) ||
    body.totalCount < 0 ||
    !Number.isInteger(body.totalPages) ||
    body.totalPages < 0
  )
    throw new Error('بيانات إحصائيات الطلبات غير مكتملة');
  return body as { items: Order[]; totalCount: number; totalPages: number; page?: number };
}

// Home counters classify each order by where it actually stands, reading the local
// Order.Status for internal orders and the Zuhal state for shipped Zuhal orders
// (their Order.Status never reaches Out for Delivery/Delivered/Refused/Postponed).
export const ORDER_OUTCOMES = [
  'processing',
  'confirmed',
  'shipping',
  'delivered',
  'completed',
  'refused',
  'stuck',
  'cancelled',
  'postponed',
] as const;
export type OrderOutcome = (typeof ORDER_OUTCOMES)[number];
const BY_OLIVERY: Record<string, OrderOutcome> = {
  // On the road: from the courier heading to the merchant until the hand-over.
  picking_up: 'shipping',
  picked_up: 'shipping',
  in_branch: 'shipping',
  ready_for_dispatch: 'shipping',
  to_branch: 'shipping',
  in_progress: 'shipping',
  delivered: 'delivered',
  delivered_with_return: 'delivered',
  // Cash collection only follows a delivery; the order is closed once it is paid out.
  money_received: 'delivered',
  money_in: 'delivered',
  money_out: 'delivered',
  paid: 'completed',
  completed: 'completed',
  rejected: 'refused',
  stuck: 'stuck',
  canceled: 'cancelled',
  reschedule: 'postponed',
};
const BY_STATUS: Record<string, OrderOutcome> = {
  processing: 'processing',
  // Accepted and being prepared, not yet moving.
  confirmed: 'confirmed',
  printedconfirmed: 'confirmed',
  readyfordispatch: 'confirmed',
  incompany: 'confirmed',
  outfordelivery: 'shipping',
  delivered: 'delivered',
  completed: 'completed',
  refusedondelivery: 'refused',
  stuck: 'stuck',
  cancelled: 'cancelled',
  postponed: 'postponed',
};
const ZUHAL_RETURNING = [
  'branch_returned',
  'ready_for_return',
  'returned_in_progress',
  'returned_delivered',
  'completed_returned',
  'deleted',
];
type OutcomeFields = Pick<Order, 'status' | 'oliveryStatus' | 'orderType' | 'deliveryCarrier'>;
export function orderOutcome(order: OutcomeFields): OrderOutcome | null {
  // Return orders run their own lifecycle and are not sales outcomes.
  if (normalizeStatus(order.orderType) === 'return') return null;
  const shipment = order.oliveryStatus?.trim();
  const status = normalizeStatus(order.status);
  // Al Basha reports in its own vocabulary, so its orders follow the local status.
  if (shipment && !isAlBashaOrder(order)) {
    const code = shipmentCode(shipment);
    const byShipment = BY_OLIVERY[code];
    if (byShipment) return byShipment;
    // A shipment on its way back is no longer "confirmed", whatever the local status still says.
    if (ZUHAL_RETURNING.includes(code)) return status === 'cancelled' ? 'cancelled' : null;
  }
  // Completed_return is deliberately unclassified: it may close a cancelled or a refused order.
  return BY_STATUS[status] ?? null;
}
export function outcomeCounts(orders: OutcomeFields[]) {
  const counts = Object.fromEntries(ORDER_OUTCOMES.map((key) => [key, 0])) as Record<
    OrderOutcome,
    number
  >;
  for (const order of orders) {
    const outcome = orderOutcome(order);
    if (outcome) counts[outcome]++;
  }
  return counts;
}
