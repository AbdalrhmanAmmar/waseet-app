import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceNumber, loginUser, formatBalance } from '../src/domain/balance';
import { normalizeUser } from '../src/auth/session';
import {
  dailyOrders,
  periodBounds,
  orderPage,
  orderOutcome,
  ordersWithin,
  outcomeCounts,
  periodLabel,
  periodWindow,
  rangeError,
} from '../src/domain/home-orders';
import { order } from '../src/api/normalizers';
const account = { userId: 7, role: 'Merchant', token: 'test' };
test('login balances normalize nested and sibling fields while preserving zero and negative balances', () => {
  const outer = normalizeUser(
    loginUser({ user: account, dollarBalance: '1250.50', token: 'session' }),
  );
  assert.equal(outer.dollarBalance, 1250.5);
  assert.equal(outer.token, 'session');
  assert.equal(
    normalizeUser(loginUser({ user: { ...account, dollarBalance: 0 }, dollarBalance: 9 }))
      .dollarBalance,
    0,
  );
  assert.equal(normalizeUser({ ...account, dollarBalance: -3.25 }).dollarBalance, -3.25);
  assert.equal(formatBalance(0), '0.00');
  for (const value of [null, undefined, '', '  ', false, true, {}, [], Infinity, 'NaN'])
    assert.equal(balanceNumber(value), null);
});
test('missing or null profile balance keeps last known value explicitly stale and cannot turn it into zero', () => {
  const user = normalizeUser({ ...account, dollarBalance: 1250 });
  for (const raw of [{}, { dollarBalance: null }, { dollarBalance: 'invalid' }]) {
    const next = normalizeUser(raw, user);
    assert.equal(next.dollarBalance, 1250);
    assert.equal(next.balanceStale, true);
    assert.equal(next.balanceUpdatedAt, user.balanceUpdatedAt);
  }
  const zero = normalizeUser({ dollarBalance: 0 }, user);
  assert.equal(zero.dollarBalance, 0);
  assert.equal(zero.balanceStale, false);
  assert.equal(normalizeUser(account).dollarBalance, null);
});
test('daily order buckets cover calendar days across month boundaries and reject incomplete dates', () => {
  const now = new Date(2026, 8, 2, 12);
  const bounds = periodBounds(7, now);
  const start = new Date(bounds.from);
  assert.equal(start.getDate(), 27);
  assert.equal(start.getMonth(), 7);
  const values = [
    order({ orderId: 1, createdAt: new Date(2026, 7, 27, 13).toISOString() }),
    order({ orderId: 2, createdAt: now.toISOString() }),
  ];
  const buckets = dailyOrders(values, bounds.from, 7);
  assert.equal(buckets.length, 7);
  assert.equal(buckets[0].count, 1);
  assert.equal(buckets[6].count, 1);
  assert.throws(() => dailyOrders([order({ orderId: 3 })], bounds.from, 7));
  assert.throws(() => dailyOrders([order({ createdAt: '2020-01-01' })], bounds.from, 7));
  assert.throws(() => orderPage({ items: [], totalCount: 0 }));
  assert.equal(orderPage({ data: { items: [], totalCount: 0, totalPages: 0 } }).totalCount, 0);
});

test('home outcomes read the local status for internal orders and Zuhal for shipped ones', () => {
  const cases: [Record<string, unknown>, string | null][] = [
    // Internal: local Order.Status is the source of truth.
    [{ status: 'Processing' }, 'processing'],
    [{ status: 'Confirmed' }, 'confirmed'],
    [{ status: 'Ready for Dispatch' }, 'confirmed'],
    [{ status: 'Out for Delivery' }, 'shipping'],
    [{ status: 'Delivered' }, 'delivered'],
    [{ status: 'Completed' }, 'completed'],
    [{ status: 'Refused on Delivery' }, 'refused'],
    [{ status: 'Stuck' }, 'stuck'],
    [{ status: 'Cancelled' }, 'cancelled'],
    [{ status: 'Postponed' }, 'postponed'],
    [{ status: 'Completed_return' }, null],
    // Zuhal: Order.Status stops at Printed Confirmed / In_Company; Zuhal's state decides.
    [{ status: 'Printed Confirmed', oliveryStatus: 'waiting_printed' }, 'confirmed'],
    [{ status: 'In_Company', oliveryStatus: 'waiting' }, 'confirmed'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'picking_up' }, 'shipping'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'picked_up' }, 'shipping'],
    [{ status: 'In_Company', oliveryStatus: 'جاري التوصيل' }, 'shipping'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'delivered' }, 'delivered'],
    [{ status: 'In_Company', oliveryStatus: 'تم التسليم' }, 'delivered'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'delivered_with_return' }, 'delivered'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'money_in' }, 'delivered'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'paid' }, 'completed'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'completed' }, 'completed'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'rejected' }, 'refused'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'مرفوض' }, 'refused'],
    [{ status: 'Confirmed', oliveryStatus: 'stuck' }, 'stuck'],
    [{ status: 'Cancelled', oliveryStatus: 'canceled' }, 'cancelled'],
    [{ status: 'Printed Confirmed', oliveryStatus: 'reschedule' }, 'postponed'],
    // Not yet shipped, or provider state not decisive: local status decides.
    [{ status: 'Stuck', oliveryStatus: null }, 'stuck'],
    [{ status: 'Cancelled', oliveryStatus: 'branch_returned' }, 'cancelled'],
    // A Zuhal shipment on its way back is not "confirmed", whatever the local status says.
    [{ status: 'Printed Confirmed', oliveryStatus: 'branch_returned' }, null],
    [{ status: 'In_Company', oliveryStatus: 'completed_returned' }, null],
    [{ status: 'Printed Confirmed', oliveryStatus: 'مرجع معالج' }, null],
    // Al Basha speaks its own vocabulary: the local status decides.
    [{ status: 'Confirmed', deliveryType: 'AlBasha', oliveryStatus: 'delivered' }, 'confirmed'],
    // Return orders are not sales outcomes.
    [{ status: 'Processing', orderType: 'Return' }, null],
  ];
  for (const [raw, expected] of cases)
    assert.equal(
      orderOutcome(order({ orderId: 1, orderType: 'Normal', ...raw })),
      expected,
      JSON.stringify(raw),
    );
  const counts = outcomeCounts(cases.map(([raw]) => order({ orderType: 'Normal', ...raw })));
  assert.deepEqual(counts, {
    processing: 1,
    confirmed: 5,
    shipping: 4,
    delivered: 5,
    completed: 3,
    refused: 3,
    stuck: 3,
    cancelled: 3,
    postponed: 2,
  });
});

test('custom from–to period: bounds, day count, label and limits', () => {
  const now = new Date(2026, 11, 20, 15);
  const window = periodWindow({ kind: 'range', from: '2026-12-01', to: '2026-12-10' }, now);
  assert.equal(window.days, 10);
  assert.equal(new Date(window.from!).getDate(), 1);
  assert.equal(new Date(window.from!).getHours(), 0);
  assert.equal(new Date(window.to!).getDate(), 10);
  assert.equal(new Date(window.to!).getHours(), 23);
  assert.equal(window.chartFrom, window.from);
  // The chart buckets line up with the chosen days, across a month boundary too.
  const across = periodWindow({ kind: 'range', from: '2026-11-28', to: '2026-12-02' }, now);
  assert.equal(across.days, 5);
  assert.equal(dailyOrders([], across.chartFrom, across.days).length, 5);
  assert.equal(periodWindow({ kind: 'days', days: 7 }, now).days, 7);
  assert.equal(periodLabel({ kind: 'days', days: 30 }), 'آخر 30 يومًا');
  assert.match(
    periodLabel({ kind: 'range', from: '2026-12-01', to: '2026-12-10' }),
    /^من .+ إلى .+$/,
  );
  assert.doesNotMatch(periodLabel({ kind: 'range', from: '2026-12-05', to: '2026-12-05' }), /إلى/);
  assert.equal(rangeError('2026-12-01', '2026-12-10', now), null);
  assert.equal(rangeError('2026-12-05', '2026-12-05', now), null);
  assert.match(rangeError('2026-12-10', '2026-12-01', now)!, /يسبق/);
  assert.match(rangeError('2026-12-01', '2026-12-25', now)!, /المستقبل/);
  assert.match(rangeError('2026-06-01', '2026-12-10', now)!, /أقصى فترة/);
  assert.match(rangeError('2026-02-30', '2026-12-10', now)!, /اختر تاريخ/);
});

test('all-orders period: no dates are sent, and the chart draws the latest month', () => {
  const now = new Date(2026, 11, 20, 15);
  const all = periodWindow({ kind: 'all' }, now);
  // Nothing to filter by on the server: every order of the account is counted.
  assert.equal(all.from, undefined);
  assert.equal(all.to, undefined);
  assert.equal(all.days, 30);
  assert.equal(new Date(all.chartFrom).getDate(), 21);
  assert.equal(new Date(all.chartFrom).getMonth(), 10);
  assert.equal(periodLabel({ kind: 'all' }), 'كل الفترات');
  const at = (y: number, m: number, d: number, h = 12) =>
    order({ orderId: d + m * 100, createdAt: new Date(y, m, d, h).toISOString() });
  const orders = [
    at(2026, 11, 20), // today
    at(2026, 10, 21, 0), // first day of the window
    at(2026, 10, 20, 23), // the day before it
    at(2025, 5, 1), // long ago
    order({ orderId: 9999 }), // no creation date
  ];
  // Counters use all five; the chart only what falls inside its 30 days, without throwing.
  const charted = ordersWithin(orders, all.chartFrom, all.days);
  assert.equal(charted.length, 2);
  assert.equal(dailyOrders(charted, all.chartFrom, all.days).length, 30);
  assert.equal(outcomeCounts(orders).processing, 0);
});
