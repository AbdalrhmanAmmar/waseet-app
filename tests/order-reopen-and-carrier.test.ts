// Cancelled → Processing (management reopen), Al Basha orders, and the response fields
// the app reads for carriers, the creating employee and Zuhal's hold reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { order as normalizeOrder, orderDetails } from '../src/api/normalizers';
import {
  internalActionFor,
  internalRequiresNote,
  internalTargets,
} from '../src/domain/internal-order-policy';
import {
  externalActionFor,
  externalActionReason,
  externalClosedFor,
  externalReturnAccessReason,
  externalTargets,
  externalTerminal,
} from '../src/domain/external-order-policy';
import { carrierReference, isAlBashaOrder } from '../src/domain/order-carrier';
import { resolveDeliveryMode } from '../src/domain/order-delivery-list';
import { guardedStatusChange, uncertainStatuses } from '../src/api/shared/order-guards';

const management = { role: 'ManagementEmployee', userId: 7 };
const OTHERS = ['Merchant', 'MerchantEmployee', 'SalesEmployee', 'DeliveryAgent'];
const internal = orderDetails(
  {
    orderId: 31,
    status: 'Cancelled',
    orderType: 'Normal',
    olivery: null,
    customerArea: 'دمشق',
    items: [],
  },
  31,
);
const external = orderDetails(
  {
    orderId: 41,
    status: 'Cancelled',
    orderType: 'Normal',
    customerArea: 'حلب',
    deliveryMode: 'external',
    oliveryOrderId: 900,
    oliverySequence: 'SEQ-900',
    oliveryStatus: 'completed_returned',
    items: [],
  },
  41,
);

test('only management reopens a cancelled order, internal or external', () => {
  assert.deepEqual(internalTargets(internal, management, 'internal'), [
    'Processing',
    'Completed_return',
  ]);
  assert.deepEqual(externalTargets(external, management, 'external'), ['Processing']);
  for (const role of OTHERS) {
    assert.deepEqual(internalTargets(internal, { role, userId: 7 }, 'internal'), [], role);
    assert.deepEqual(externalTargets(external, { role, userId: 7 }, 'external'), [], role);
  }
  // Return orders keep their own lifecycle.
  assert.deepEqual(
    internalTargets({ ...internal, orderType: 'Return' }, management, 'internal'),
    [],
  );
});

test('reopening needs a reason and explains what happens to the Zuhal shipment', () => {
  assert.equal(internalRequiresNote('Cancelled', 'Processing'), true);
  assert.equal(internalRequiresNote('Cancelled', 'Completed_return'), false);
  assert.equal(internalActionFor('Cancelled', 'Processing')?.label, 'إعادة فتح الطلب');
  assert.equal(internalActionFor('Stuck', 'Processing')?.label, 'حل العالق');
  assert.match(externalActionFor(external, 'Processing')!.effect, /تُنشأ له شحنة جديدة/);
  assert.match(
    externalActionFor(
      { ...external, oliveryOrderId: null, oliverySequence: null, oliveryStatus: null },
      'Processing',
    )!.effect,
    /يمكن تأكيده وإرساله إلى زحل/,
  );
  // A reopened order whose old shipment is cancelled at Zuhal may be confirmed again.
  const reopened = { ...external, status: 'Processing' };
  assert.equal(externalActionReason({ ...reopened, oliveryStatus: 'canceled' }, 'Confirmed'), null);
  assert.ok(externalActionReason({ ...reopened, oliveryStatus: 'picked_up' }, 'Confirmed'));
});

test('a cancelled external order is closed for everyone except management', () => {
  assert.equal(externalTerminal(external), true);
  assert.equal(externalClosedFor(external, management), false);
  for (const role of OTHERS) assert.equal(externalClosedFor(external, { role, userId: 7 }), true);
});

test('guard: reopen is refused without a note and for non-management before any write', async () => {
  const run = async (actor: { role: string; userId: number }, notes?: string) => {
    uncertainStatuses.clear();
    let state = internal;
    const posts: unknown[] = [];
    const result = await guardedStatusChange(
      { orderId: 31, status: 'Processing', notes, expectedStatus: 'Cancelled' },
      async (args) => {
        if (args.url === 'delivery-areas')
          return { data: [{ deliveryAreaId: 1, city: 'دمشق', fee: 3, isInternalDelivery: true }] };
        if (args.method === 'POST') {
          posts.push(args.data);
          state = { ...state, status: 'Processing' };
        }
        return { data: state };
      },
      actor,
    );
    return { result, posts };
  };
  const noNote = await run(management);
  assert.match(String(noNote.result.error?.message), /إعادة فتح الطلب/);
  assert.equal(noNote.posts.length, 0);
  const merchant = await run({ role: 'Merchant', userId: 7 }, 'أرجو إعادة الفتح');
  assert.ok(merchant.result.error);
  assert.equal(merchant.posts.length, 0);
  const ok = await run(management, 'ألغي بالخطأ');
  assert.equal(ok.result.error, undefined);
  assert.deepEqual(ok.posts, [{ targetStatus: 'Processing', note: 'ألغي بالخطأ' }]);
});

test('Al Basha orders: external, read-only status, no Zuhal return processing', () => {
  const areas = [{ deliveryAreaId: 1, city: 'دمشق', fee: 3, isInternalDelivery: true }];
  for (const raw of [
    { deliveryType: 'AlBasha', alBashaReference: 'BSH-77', alBashaStatus: 'قيد التوصيل' },
    { delivery_type: 'al_basha', al_basha_sequence: 5512 },
    { DeliveryType: 'الباشا', alBasha: { status: 'تم الاستلام', reference: 'B-9' } },
  ]) {
    const order = orderDetails(
      {
        orderId: 51,
        status: 'Confirmed',
        orderType: 'Normal',
        customerArea: 'دمشق',
        items: [],
        ...raw,
      },
      51,
    );
    assert.equal(isAlBashaOrder(order), true, JSON.stringify(raw));
    // Converted orders keep their original internal area but are routed externally.
    assert.equal(resolveDeliveryMode(order, areas), 'external');
    assert.deepEqual(externalTargets(order, management, 'external'), []);
    assert.match(externalReturnAccessReason(order, management, 'external') ?? '', /الباشا/);
    assert.equal(carrierReference(order)?.name, 'الباشا');
  }
  const basha = normalizeOrder({ orderId: 51, deliveryType: 'AlBasha', bashaReference: 'BSH-77' });
  assert.deepEqual(carrierReference(basha), {
    carrier: 'albasha',
    name: 'الباشا',
    reference: 'BSH-77',
  });
  // Its own order number is never mistaken for a shipment reference.
  assert.equal(
    carrierReference(normalizeOrder({ orderId: 51, deliveryType: 'AlBasha', bashaOrderId: 51 })),
    null,
  );
});

test('Zuhal orders expose their sequence, hold reason and the employee who created them', () => {
  const order = normalizeOrder({
    orderId: 61,
    status: 'Printed Confirmed',
    olivery: {
      orderId: 900,
      sequence: 'SEQ-900',
      oliveryStatus: 'stuck',
      rejectReason: ' العميل لا يرد ',
    },
    createdByMerchantEmployeeId: 144,
    created_by_merchant_employee_name: ' سارة ',
  });
  assert.equal(order.deliveryCarrier, 'olivery');
  assert.deepEqual(carrierReference(order), {
    carrier: 'olivery',
    name: 'زحل',
    reference: 'SEQ-900',
  });
  assert.equal(order.oliveryRejectReason, 'العميل لا يرد');
  assert.equal(order.createdByMerchantEmployeeName, 'سارة');
  // Internal orders carry no carrier and no shipment number.
  const plain = normalizeOrder({ orderId: 62, status: 'Processing', olivery: null });
  assert.equal(plain.deliveryCarrier, null);
  assert.equal(carrierReference(plain), null);
  assert.equal(plain.oliveryRejectReason, null);
});
