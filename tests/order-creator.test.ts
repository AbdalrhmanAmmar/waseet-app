import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../src/types/models';
import {
  collectCreators,
  creatorChoices,
  creatorFilterLabel,
  creatorQueryParams,
  filterByCreator,
} from '../src/domain/order-creator';
import { orderFeedKey } from '../src/hooks/shared/use-order-list';

const o = (orderId: number, id?: number, name?: string) =>
  ({
    orderId,
    userId: 163,
    createdByMerchantEmployeeId: id ?? null,
    createdByMerchantEmployeeName: name ?? null,
  }) as unknown as Order;
const ORDERS = [o(1, 7, 'أحمد علي'), o(2, 9, 'سارة'), o(3), o(4, 7, 'أحمد علي'), o(5, 11)];
const ids = (list: Order[]) => list.map((order) => order.orderId);
const merchant = { role: 'Merchant', userId: 163 };
const employee = { role: 'MerchantEmployee', userId: 7 };

test('creator filter: all, the owner, every employee, one employee by id or by a typed name', () => {
  assert.deepEqual(ids(filterByCreator(ORDERS, { kind: 'all' }, employee)), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(filterByCreator(ORDERS, { kind: 'owner' }, merchant)), [3]);
  // Every employee's orders: everything but the owner's own.
  assert.deepEqual(ids(filterByCreator(ORDERS, { kind: 'employees' }, merchant)), [1, 2, 4, 5]);
  assert.deepEqual(
    ids(filterByCreator(ORDERS, { kind: 'employee', id: '7', name: 'أحمد علي' }, merchant)),
    [1, 4],
  );
  assert.deepEqual(
    ids(filterByCreator(ORDERS, { kind: 'employee', id: null, name: '  سارة ' }, employee)),
    [2],
  );
  assert.deepEqual(
    ids(filterByCreator(ORDERS, { kind: 'employee', id: null, name: 'احمد' }, employee)),
    [],
  );
  // Roles outside a merchant account are never filtered.
  assert.equal(
    filterByCreator(ORDERS, { kind: 'owner' }, { role: 'SalesEmployee', userId: 1 }).length,
    5,
  );
});

test('the server gets the employee id, or the typed name; the owner has no server filter', () => {
  assert.deepEqual(creatorQueryParams({ kind: 'all' }), {});
  assert.deepEqual(creatorQueryParams({ kind: 'owner' }), {});
  assert.deepEqual(creatorQueryParams({ kind: 'employees' }), {});
  assert.deepEqual(creatorQueryParams({ kind: 'employee', id: '7', name: 'أحمد' }), {
    CreatedByMerchantEmployeeId: '7',
  });
  assert.deepEqual(creatorQueryParams({ kind: 'employee', id: null, name: ' سارة | ب ' }), {
    MerchantEmployeeName: 'سارة | ب',
  });
  // The cache key keeps the old shape when nothing is filtered, and survives "|" in a name.
  assert.equal(orderFeedKey(163, null), '163');
  assert.equal(orderFeedKey(163, { from: 'a', to: 'b' }), '163|a|b');
  const key = orderFeedKey(163, null, { kind: 'employee', id: null, name: 'سارة | ب' });
  const [user, from, to, creator] = key.split('|');
  assert.deepEqual([user, from, to], ['163', '', '']);
  assert.equal(new URLSearchParams(creator).get('MerchantEmployeeName'), 'سارة | ب');
});

test('picker names come from the employee list and the orders seen; the viewer is first', () => {
  const known = collectCreators([{ id: '9', name: 'سارة محمد' }], ORDERS);
  assert.deepEqual(
    known.map((choice) => [choice.id, choice.name]),
    [
      ['9', 'سارة محمد'],
      ['7', 'أحمد علي'],
      ['11', 'موظف #11'],
    ],
  );
  // A real name replaces the placeholder once an order brings it.
  assert.equal(collectCreators(known, [o(6, 11, 'ليلى')]).find((c) => c.id === '11')?.name, 'ليلى');
  const list = creatorChoices(known, employee);
  assert.equal(list[0].label, 'أنا (أحمد علي)');
  assert.deepEqual(
    creatorChoices(known, employee, 'سارة').map((choice) => choice.id),
    ['9'],
  );
  assert.equal(
    creatorFilterLabel({ kind: 'employee', id: '7', name: 'أحمد علي' }, employee),
    'طلباتي',
  );
  assert.equal(creatorFilterLabel({ kind: 'all' }, merchant), 'كل الطلبات');
  assert.equal(creatorFilterLabel({ kind: 'owner' }, merchant), 'طلباتي');
  assert.equal(creatorFilterLabel({ kind: 'employees' }, merchant), 'كل الموظفين');
  assert.equal(creatorFilterLabel({ kind: 'owner' }, employee), 'صاحب الحساب');
});
