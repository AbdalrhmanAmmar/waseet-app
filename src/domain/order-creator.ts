import type { Order } from '@/types/models';

// Who created an order inside a merchant account. An employee-created order keeps the owner
// merchant in userId and names the employee in createdByMerchantEmployeeId/Name.
type Viewer = { role?: string | null; userId?: unknown } | null | undefined;
const present = (value: unknown) =>
  (typeof value === 'number' && value > 0) || (typeof value === 'string' && !!value.trim());
const same = (a: unknown, b: unknown) => present(a) && present(b) && String(a) === String(b);

export type CreatorFilter = 'all' | 'mine' | 'others';
export const isMerchantAccount = (role: unknown) =>
  role === 'Merchant' || role === 'MerchantEmployee';

/** True when the viewer created this order themselves (not a colleague or the account owner). */
export function createdByViewer(order: Order, viewer: Viewer) {
  if (viewer?.role === 'MerchantEmployee')
    return same(order.createdByMerchantEmployeeId, viewer.userId);
  // The merchant's own orders carry no employee creator.
  if (viewer?.role === 'Merchant') return !present(order.createdByMerchantEmployeeId);
  return true;
}

export function filterByCreator(orders: Order[], filter: CreatorFilter, viewer: Viewer) {
  if (filter === 'all' || !isMerchantAccount(viewer?.role)) return orders;
  return orders.filter((order) => createdByViewer(order, viewer) === (filter === 'mine'));
}

/** "أنت", the employee's name, or the account owner — null when the response says nothing. */
export function orderCreatorLabel(order: Order, viewer: Viewer): string | null {
  const name = order.createdByMerchantEmployeeName?.trim();
  if (present(order.createdByMerchantEmployeeId)) {
    if (
      viewer?.role === 'MerchantEmployee' &&
      same(order.createdByMerchantEmployeeId, viewer.userId)
    )
      return 'أنت';
    return name || `موظف #${String(order.createdByMerchantEmployeeId)}`;
  }
  if (name) return name;
  if (viewer?.role === 'Merchant') return 'أنت (صاحب الحساب)';
  return viewer?.role === 'MerchantEmployee' ? 'التاجر (صاحب الحساب)' : null;
}
