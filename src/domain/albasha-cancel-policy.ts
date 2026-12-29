import type { Order } from '@/types/models';
import { isManagement, type OrderActor } from './internal-order-policy';
import { actorActive, hasReference } from './external-order-policy';
import { isAlBashaOrder } from './order-carrier';
import { normalizeStatus } from './order-workflow';

// POST orders/{id}/cancel-albasha. Management cancels any Al Basha order; everyone else cancels
// the orders they may edit: the merchant every order of the account, a merchant employee any
// colleague's order but not the owner's, a sales employee their own. The server has the last word
// on whether Al Basha still accepts the cancellation.
export type AlBashaCancelDecision = { allowed: true } | { allowed: false; reason: string | null };

const no = (reason: string | null): AlBashaCancelDecision => ({ allowed: false, reason });

export function alBashaCancelDecision(
  order: Order,
  actor: OrderActor | null | undefined,
): AlBashaCancelDecision {
  // Not an Al Basha order, or a role that never cancels: nothing to show.
  if (!isAlBashaOrder(order) || normalizeStatus(order.orderType) === 'return') return no(null);
  if (
    !actor ||
    !['ManagementEmployee', 'Merchant', 'MerchantEmployee', 'SalesEmployee'].includes(actor.role)
  )
    return no(null);
  if (!actorActive(actor)) return no('الحساب غير نشط؛ إلغاء الطلب غير متاح.');
  if (normalizeStatus(order.status) === 'cancelled') return no('هذا الطلب ملغي بالفعل.');
  if (isManagement(actor)) return { allowed: true };
  if (actor.role === 'MerchantEmployee') {
    if (
      hasReference(order.userId) &&
      hasReference(actor.ownerMerchantId) &&
      String(order.userId) !== String(actor.ownerMerchantId)
    )
      return no('هذا الطلب لا يخص حساب التاجر الذي تعمل معه.');
    if (!hasReference(order.createdByMerchantEmployeeId))
      return no('لا يمكن إلغاء طلبات صاحب الحساب؛ يمكنك إلغاء طلبات الموظفين فقط.');
    return { allowed: true };
  }
  // Merchant and sales lists are already scoped to them by the server; a missing userId is fine.
  if (
    hasReference(order.userId) &&
    (!hasReference(actor.userId) || String(order.userId) !== String(actor.userId))
  )
    return no(
      actor.role === 'Merchant'
        ? 'يمكنك إلغاء طلبات حسابك فقط.'
        : 'يمكنك إلغاء الطلبات التي أنشأتها فقط.',
    );
  return { allowed: true };
}
