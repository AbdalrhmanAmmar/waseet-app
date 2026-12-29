import type { Order, User } from '@/types/models';
import type { DeliveryMode } from './order-workflow';
import { normalizeStatus } from './order-workflow';
export type OrderActor = {
  role: string;
  userId: unknown;
  ownerMerchantId?: unknown;
  accountStatus?: string;
};
export const internalTerminal = (status: string, orderType?: unknown) =>
  ['completed', 'completedreturn', 'completedreturned', 'closed'].includes(
    normalizeStatus(status),
  ) ||
  (normalizeStatus(orderType) === 'return' && normalizeStatus(status) === 'cancelled');
const normal: Record<string, string[]> = {
  processing: ['Confirmed', 'Stuck', 'Cancelled'],
  confirmed: ['Ready for Dispatch', 'Out for Delivery', 'Cancelled'],
  readyfordispatch: ['Out for Delivery', 'Cancelled'],
  outfordelivery: ['Delivered', 'Refused on Delivery', 'Postponed', 'Stuck', 'Cancelled'],
  postponed: ['Out for Delivery', 'Cancelled'],
  stuck: ['Processing', 'Cancelled'],
  delivered: ['Completed'],
  // Management may reopen a cancelled order instead of closing it as a return.
  cancelled: ['Processing', 'Completed_return'],
  // Customer took it after all, or management cancels it; both refund a deducted delivery fee.
  refusedondelivery: ['Delivered', 'Cancelled', 'Completed_return'],
};
// Management may cancel an internal return at any stage, even once it is completed. Nothing is
// restocked or settled before completed_returned, and a cancelled return is final (no reopening).
const returns: Record<string, string[]> = {
  processing: ['Confirmed', 'Cancelled'],
  confirmed: ['returned_in_progress', 'Cancelled'],
  returnedinprogress: ['returned_delivered', 'Cancelled'],
  returneddelivered: ['completed_returned', 'Cancelled'],
  completedreturned: ['Cancelled'],
};
export const isReturnOrder = (order: Pick<Order, 'orderType'> | null | undefined) =>
  normalizeStatus(order?.orderType) === 'return';
/** A cancelled return: final, never reopened or completed. */
export const returnCancelled = (order: Pick<Order, 'orderType' | 'status'>) =>
  isReturnOrder(order) && normalizeStatus(order.status) === 'cancelled';
export function internalContextValid(order: Order, mode: DeliveryMode) {
  return (
    mode === 'internal' && ['normal', 'return'].includes(String(order.orderType).toLowerCase())
  );
}
export function isManagement(actor: OrderActor | null | undefined) {
  return actor?.role === 'ManagementEmployee';
}
export function canEditInternal(
  order: Order,
  actor: OrderActor | null | undefined,
  mode: DeliveryMode,
) {
  return (
    internalContextValid(order, mode) &&
    isManagement(actor) &&
    !['pending', 'rejected', 'suspended', 'blocked', 'inactive', 'disabled'].includes(
      actor?.accountStatus?.toLowerCase() ?? '',
    )
  );
}
export function internalTargets(
  order: Order,
  actor: OrderActor | null | undefined,
  mode: DeliveryMode,
): string[] {
  if (
    !actor ||
    !internalContextValid(order, mode) ||
    ['pending', 'rejected', 'suspended', 'blocked', 'inactive', 'disabled'].includes(
      actor.accountStatus?.toLowerCase() ?? '',
    )
  )
    return [];
  const role = actor.role;
  if (
    ![
      'Merchant',
      'MerchantEmployee',
      'SalesEmployee',
      'DeliveryAgent',
      'ManagementEmployee',
    ].includes(role)
  )
    return [];
  const returning = String(order.orderType).toLowerCase() === 'return';
  const from = normalizeStatus(order.status);
  const targets = (returning ? returns : normal)[from] ?? [];
  const management = isManagement(actor);
  const delivery = role === 'DeliveryAgent';
  return targets.filter((target) => {
    const to = normalizeStatus(target);
    if (returning) {
      if (to === 'cancelled') return management;
      if (order.isReturnFinalized === true) return false;
      return management || (delivery && ['returnedinprogress', 'returneddelivered'].includes(to));
    }
    if (management) return true;
    // Cancelling a refused order refunds the merchant's delivery fee: management only.
    if (to === 'cancelled') return from !== 'refusedondelivery';
    if (from === 'stuck' && to === 'processing')
      return ['Merchant', 'MerchantEmployee', 'SalesEmployee'].includes(role);
    return (
      delivery &&
      ((from === 'outfordelivery' &&
        ['delivered', 'refusedondelivery', 'postponed', 'stuck'].includes(to)) ||
        (from === 'refusedondelivery' && to === 'delivered'))
    );
  });
}
/** Final for this actor: a terminal status with nothing left they may do (a completed return can
 * still be cancelled by management). */
export const internalClosedFor = (
  order: Order,
  actor: OrderActor | null | undefined,
  mode: DeliveryMode,
) =>
  internalTerminal(order.status, order.orderType) &&
  internalTargets(order, actor, mode).length === 0;
export const actorFromUser = (user: User | null): OrderActor | null =>
  user
    ? {
        role: user.role,
        userId: user.userId,
        ownerMerchantId: user.ownerMerchantId,
        accountStatus: user.accountStatus ?? user.status,
      }
    : null;
export const internalActionCopy: Record<
  string,
  {
    label: string;
    effect: string;
    icon:
      | 'check-circle-outline'
      | 'truck-outline'
      | 'pause-circle-outline'
      | 'close-circle-outline'
      | 'package-variant-closed'
      | 'restore';
  }
> = {
  confirmed: {
    label: 'تأكيد الطلب',
    effect: 'اعتماد الطلب للمرحلة التالية.',
    icon: 'check-circle-outline',
  },
  readyfordispatch: {
    label: 'تجهيز للتوصيل',
    effect: 'مرحلة اختيارية قبل إخراج الطلب للتوصيل.',
    icon: 'package-variant-closed',
  },
  outfordelivery: {
    label: 'إخراج للتوصيل',
    effect: 'تُخصم كميات الطلب من المخزون إن لم تكن قد خُصمت سابقًا.',
    icon: 'truck-outline',
  },
  delivered: {
    label: 'تسجيل التسليم',
    effect: 'تأكد من استلام العميل؛ تُحتسب الأرباح المستحقة عند التسليم.',
    icon: 'check-circle-outline',
  },
  refusedondelivery: {
    label: 'رفض الاستلام',
    effect: 'قد تخصم رسوم التوصيل من التاجر. لا يعود المخزون حتى الإغلاق كراجع.',
    icon: 'close-circle-outline',
  },
  postponed: {
    label: 'تأجيل التوصيل',
    effect: 'يصبح الطلب متاحًا لمحاولة توصيل لاحقة.',
    icon: 'pause-circle-outline',
  },
  stuck: {
    label: 'تعليق الطلب',
    effect: 'أضف سبب التعليق ليتابعه المسؤول عن الطلب.',
    icon: 'pause-circle-outline',
  },
  processing: {
    label: 'حل العالق',
    effect: 'تعود الحالة إلى قيد المعالجة. ملاحظة الحل مطلوبة.',
    icon: 'check-circle-outline',
  },
  cancelled: {
    label: 'إلغاء الطلب',
    effect: 'الإلغاء لا يعيد المخزون. استعادته تتم عند الإغلاق كراجع.',
    icon: 'close-circle-outline',
  },
  completed: {
    label: 'إكمال الطلب',
    effect: 'إغلاق البيع المسلم نهائيًا دون إعادة المخزون.',
    icon: 'check-circle-outline',
  },
  completedreturn: {
    label: 'إغلاق كراجع',
    effect: 'تُستعاد الكميات التي سبق خصمها، وتصبح الحالة نهائية.',
    icon: 'package-variant-closed',
  },
  returnedinprogress: {
    label: 'بدء نقل المرتجع',
    effect: 'بدء استعادة الأصناف دون تسوية مالية في هذه الخطوة.',
    icon: 'truck-outline',
  },
  returneddelivered: {
    label: 'تأكيد تسليم المرتجع',
    effect: 'تأكيد وصول المرتجع. التسوية تتم عند الإكمال.',
    icon: 'package-variant-closed',
  },
  completedreturned: {
    label: 'إكمال وتسوية المرتجع',
    effect: 'تُستعاد الكميات وتُسوّى الأرباح مرة واحدة. هذه الخطوة نهائية.',
    icon: 'check-circle-outline',
  },
};

type InternalActionCopy = (typeof internalActionCopy)[string];
// Same target, different money movement: a refused order reverses its delivery-fee deduction.
const fromRefused: Record<string, InternalActionCopy> = {
  delivered: {
    label: 'تسليم بعد الرفض',
    effect:
      'العميل استلم الطلب بعد رفضه. تُرد رسوم التوصيل المخصومة للتاجر، ثم تُحتسب أرباح التسليم.',
    icon: 'check-circle-outline',
  },
  cancelled: {
    label: 'إلغاء الطلب المرفوض',
    effect:
      'تُرد رسوم التوصيل المخصومة للتاجر. لا يعود المخزون الآن؛ تتم استعادته عند الإغلاق كراجع.',
    icon: 'close-circle-outline',
  },
};
export const REOPEN_COPY = {
  label: 'إعادة فتح الطلب',
  effect:
    'يعود الطلب الملغي إلى «قيد المعالجة» ليُتابَع من جديد. لا يتغير المخزون ولا الأرصدة بإعادة الفتح، وتُحفظ ملاحظتك في سجل الطلب.',
  icon: 'restore' as const,
};
export const CANCEL_RETURN_COPY = {
  label: 'إلغاء المرتجع',
  effect:
    'سيُلغى المرتجع نهائيًا. لا يتغير المخزون ولا الأرصدة لأن التسوية لم تتم بعد، ولا يمكن استكمال هذا المرتجع بعد إلغائه.',
  icon: 'close-circle-outline' as const,
};
// The goods arrived but nothing is settled yet.
const CANCEL_DELIVERED_RETURN_COPY = {
  ...CANCEL_RETURN_COPY,
  effect:
    'وصلت أصناف المرتجع لكن التسوية لم تتم بعد؛ لن تُعاد الكميات للمخزون ولن تُسوّى الأرصدة، ولا يمكن استكمال هذا المرتجع بعد إلغائه.',
};
// Already restocked and settled: say so plainly instead of promising a reversal.
const CANCEL_COMPLETED_RETURN_COPY = {
  ...CANCEL_RETURN_COPY,
  label: 'إلغاء المرتجع المكتمل',
  effect:
    'هذا المرتجع مكتمل وتمت إعادة كمياته وتسويته. سيُسجّل ملغيًا نهائيًا؛ راجع المخزون والأرصدة بعد الإلغاء.',
};
/** Cancelled → Processing: management brings a cancelled order back to life. */
export const reopensOrder = (from: string, to: string) =>
  normalizeStatus(from) === 'cancelled' && normalizeStatus(to) === 'processing';
export function internalActionFor(
  from: string,
  to: string,
  orderType?: unknown,
): InternalActionCopy | undefined {
  const target = normalizeStatus(to);
  if (normalizeStatus(orderType) === 'return' && target === 'cancelled')
    return normalizeStatus(from) === 'completedreturned'
      ? CANCEL_COMPLETED_RETURN_COPY
      : normalizeStatus(from) === 'returneddelivered'
        ? CANCEL_DELIVERED_RETURN_COPY
        : CANCEL_RETURN_COPY;
  if (reopensOrder(from, to)) return REOPEN_COPY;
  return (
    (normalizeStatus(from) === 'refusedondelivery' ? fromRefused[target] : undefined) ??
    internalActionCopy[target]
  );
}
export const reversesRefusal = (from: string, to: string) =>
  normalizeStatus(from) === 'refusedondelivery' &&
  ['delivered', 'cancelled'].includes(normalizeStatus(to));
export function internalRequiresNote(from: string, to: string) {
  return (
    normalizeStatus(to) === 'stuck' ||
    (normalizeStatus(from) === 'stuck' && normalizeStatus(to) === 'processing') ||
    reversesRefusal(from, to) ||
    reopensOrder(from, to)
  );
}
