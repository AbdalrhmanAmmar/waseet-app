import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../src/types/models';
import {
  orderArchived,
  orderCardStatus,
  orderCopyText,
  orderMoney,
} from '../src/domain/order-card';

const base = {
  orderId: 4512,
  customerName: 'سامر',
  customerMobile: '0944123456',
  customerArea: 'دمشق',
  customerAddress: 'المزة',
  orderType: 'Normal',
  status: 'Confirmed',
  orderTotalUSD: 104,
  deliveryFee: 4,
  items: [],
} as unknown as Order;
const o = (extra: Record<string, unknown>) => ({ ...base, ...extra }) as Order;
const management = { role: 'ManagementEmployee', userId: 1 };
const merchant = { role: 'Merchant', userId: 7 };

test('money: fee, collection and net (collection minus fee); a return shows its value only', () => {
  assert.deepEqual(orderMoney(base), { returning: false, fee: 4, total: 104, net: 100 });
  assert.deepEqual(orderMoney(o({ deliveryFee: 4.1, orderTotalUSD: 10.3 })).net, 6.2);
  // Missing numbers never turn into a made-up net.
  assert.equal(orderMoney(o({ deliveryFee: undefined })).net, null);
  assert.equal(orderMoney(o({ deliveryFee: 20, orderTotalUSD: 10 })).net, null);
  assert.deepEqual(orderMoney(o({ orderType: 'Return', orderTotalUSD: 30 })), {
    returning: true,
    fee: null,
    total: 30,
    net: null,
  });
});

test('status: the Waseet badge, plus the carrier line for Zuhal and Al Basha', () => {
  assert.deepEqual(orderCardStatus(base, 'internal'), {
    badge: { label: 'مؤكد', tone: 'warning' },
    carrier: null,
  });
  assert.deepEqual(orderCardStatus(o({ oliveryStatus: 'waiting_printed' }), 'external').carrier, {
    name: 'زحل',
    label: 'بالانتظار مطبوع',
  });
  assert.deepEqual(
    orderCardStatus(o({ deliveryCarrier: 'albasha', alBashaStatus: ' قيد التوصيل ' }), 'external')
      .carrier,
    { name: 'الباشا', label: 'قيد التوصيل' },
  );
  assert.equal(orderCardStatus(o({ status: 'Cancelled' }), 'internal').badge.tone, 'danger');
});

test('archive: finished orders nobody can act on; management keeps what it can still change', () => {
  for (const status of ['Completed', 'completed_return'])
    assert.equal(orderArchived(o({ status }), 'internal', merchant), true, status);
  for (const status of ['Processing', 'Confirmed', 'Out for Delivery', 'Delivered', 'Stuck'])
    assert.equal(orderArchived(o({ status }), 'internal', merchant), false, status);
  // A cancelled internal order is archived for the merchant, but management may still reopen it.
  assert.equal(orderArchived(o({ status: 'Cancelled' }), 'internal', merchant), true);
  assert.equal(orderArchived(o({ status: 'Cancelled' }), 'internal', management), false);
  // A completed return stays with management, which may still cancel it.
  const completedReturn = o({ orderType: 'Return', status: 'completed_returned' });
  assert.equal(orderArchived(completedReturn, 'internal', management), false);
  assert.equal(orderArchived(completedReturn, 'internal', merchant), true);
  // A cancelled Al Basha order has nothing left to do.
  assert.equal(
    orderArchived(o({ status: 'Cancelled', deliveryCarrier: 'albasha' }), 'external', management),
    true,
  );
});

test('copied order details hold what a courier needs, without empty lines', () => {
  const text = orderCopyText(
    o({ deliveryCarrier: 'albasha', alBashaReference: 'BSH-1', note: 'اتصل قبل الوصول' }),
    'external',
  );
  assert.equal(
    text,
    [
      'طلب #4512',
      'رقم الشحنة (الباشا): BSH-1',
      'العميل: سامر',
      'الهاتف: 0944123456',
      'العنوان: دمشق - المزة',
      'إجمالي التحصيل: 104 USD',
      'ملاحظة: اتصل قبل الوصول',
    ].join('\n'),
  );
  assert.ok(!orderCopyText(o({ customerAddress: '', note: null }), 'internal').includes('ملاحظة'));
});
