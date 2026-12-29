import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../src/types/models';
import { alBashaCancelDecision } from '../src/domain/albasha-cancel-policy';

const basha = (extra: Record<string, unknown> = {}) =>
  ({
    orderId: 1,
    orderType: 'Normal',
    status: 'Confirmed',
    userId: 163,
    deliveryCarrier: 'albasha',
    createdByMerchantEmployeeId: null,
    ...extra,
  }) as unknown as Order;
const allowed = (order: Order, actor: Record<string, unknown>) =>
  alBashaCancelDecision(order, actor as never).allowed;

test('Al Basha cancel: management any order; the merchant the whole account', () => {
  assert.equal(allowed(basha({ userId: 999 }), { role: 'ManagementEmployee', userId: 1 }), true);
  assert.equal(allowed(basha(), { role: 'Merchant', userId: 163 }), true);
  assert.equal(
    allowed(basha({ createdByMerchantEmployeeId: 7 }), { role: 'Merchant', userId: 163 }),
    true,
  );
  assert.equal(allowed(basha(), { role: 'Merchant', userId: 164 }), false);
});

test('Al Basha cancel: an employee cancels any colleague order but not the owner’s', () => {
  const employee = { role: 'MerchantEmployee', userId: 7, ownerMerchantId: 163 };
  assert.equal(allowed(basha({ createdByMerchantEmployeeId: 7 }), employee), true);
  assert.equal(allowed(basha({ createdByMerchantEmployeeId: 9 }), employee), true);
  const owner = alBashaCancelDecision(basha(), employee);
  assert.equal(owner.allowed, false);
  assert.match(String(!owner.allowed && owner.reason), /صاحب الحساب/);
  assert.equal(allowed(basha({ userId: 500, createdByMerchantEmployeeId: 9 }), employee), false);
});

test('Al Basha cancel: sales their own; never Zuhal, delivery, cancelled or suspended', () => {
  assert.equal(allowed(basha({ userId: 40 }), { role: 'SalesEmployee', userId: 40 }), true);
  assert.equal(allowed(basha({ userId: 41 }), { role: 'SalesEmployee', userId: 40 }), false);
  const management = { role: 'ManagementEmployee', userId: 1 };
  assert.deepEqual(alBashaCancelDecision(basha({ deliveryCarrier: 'olivery' }), management), {
    allowed: false,
    reason: null,
  });
  assert.equal(allowed(basha(), { role: 'DeliveryAgent', userId: 5 }), false);
  assert.equal(allowed(basha({ status: 'Cancelled' }), management), false);
  assert.equal(allowed(basha(), { ...management, accountStatus: 'Suspended' }), false);
});
