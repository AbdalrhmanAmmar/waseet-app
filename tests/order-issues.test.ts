import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canResolveOrderIssue,
  issueActorLabel,
  issueStatusPresentation,
  orderIssueEligibility,
  orderIssueResolutionSchema,
  orderIssueSchema,
  readOrderIssues,
} from '../src/domain/order-issues';
import type { Order } from '../src/types/models';

const order = {
  orderId: 21,
  customerName: 'عميل',
  status: 'Completed',
  deliveryStatus: 'Delivered',
  oliveryStatus: null,
  orderTotalUSD: 10,
  items: [],
} satisfies Order;

test('order issues normalize dashboard fields and sort newest first', () => {
  const issues = readOrderIssues({
    data: [
      {
        order_issue_id: 3,
        note: ' أقدم ',
        created_at: '2026-09-01T00:00:00Z',
        created_by_role: 'Merchant',
        created_by_id: 7,
        status: 'Open',
      },
      {
        orderIssueId: 4,
        note: 'الأحدث',
        createdAt: '2026-10-01T00:00:00Z',
        status: 'Resolved',
        resolutionNote: 'تم التواصل',
      },
    ],
  });
  assert.deepEqual(
    issues.map((issue) => issue.orderIssueId),
    [4, 3],
  );
  assert.equal(issues[1].note, 'أقدم');
  assert.equal(issueActorLabel(issues[1]), 'التاجر #7');
  assert.equal(issueStatusPresentation(issues[0].status).label, 'تم الحل');
});

test('internal issues follow the order status, not the filtered delivery status', () => {
  // The real shape of a closed internal order: Completed with an empty DeliveryStatus.
  const completed = { ...order, status: 'Completed', deliveryStatus: null };
  assert.equal(orderIssueEligibility(completed, 'internal').allowed, true);
  assert.equal(
    orderIssueEligibility(
      { ...order, status: 'Delivered', deliveryStatus: 'Delivered' },
      'internal',
    ).allowed,
    true,
  );
  for (const status of [
    'Processing',
    'Confirmed',
    'Out for Delivery',
    'Cancelled',
    'Completed_return',
  ]) {
    const blocked = orderIssueEligibility(
      { ...order, status, deliveryStatus: 'Delivered', oliveryStatus: 'delivered' },
      'internal',
    );
    assert.equal(blocked.allowed, false, status);
    assert.match(blocked.reason ?? '', /حالة الطلب.*مكتمل/);
  }
  assert.equal(orderIssueEligibility(order, 'unknown').allowed, false);
});

test('Zuhal orders follow Zuhal: delivered or completed there opens issues', () => {
  const shipped = { ...order, status: 'Printed Confirmed', deliveryStatus: null };
  for (const oliveryStatus of ['delivered', ' delivered ', 'تم التسليم', 'completed', 'مكتمل'])
    assert.equal(
      orderIssueEligibility({ ...shipped, oliveryStatus }, 'external').allowed,
      true,
      oliveryStatus,
    );
  for (const oliveryStatus of ['picked_up', 'rejected', 'paid'])
    assert.equal(
      orderIssueEligibility({ ...shipped, oliveryStatus }, 'external').allowed,
      false,
      oliveryStatus,
    );
  const unknown = orderIssueEligibility({ ...shipped, oliveryStatus: null }, 'external');
  assert.match(unknown.reason ?? '', /حالة زحل غير متاحة/);
});

test('Al Basha orders follow the local status only', () => {
  const basha = { ...order, deliveryCarrier: 'albasha' as const, oliveryStatus: 'delivered' };
  assert.equal(orderIssueEligibility({ ...basha, status: 'Confirmed' }, 'external').allowed, false);
  assert.equal(orderIssueEligibility({ ...basha, status: 'Delivered' }, 'external').allowed, true);
});

test('issue Zod schemas and server resolve permission match the dashboard', () => {
  assert.equal(orderIssueSchema.safeParse({ note: 'مشكلة' }).success, true);
  assert.equal(orderIssueSchema.safeParse({ note: 'أ' }).success, false);
  assert.equal(
    orderIssueResolutionSchema.safeParse({ issueId: 2, resolutionNote: 'تم التواصل' }).success,
    true,
  );
  const issue = readOrderIssues({
    data: [{ orderIssueId: 2, note: 'وصف المشكلة', status: 'Open' }],
  })[0];
  assert.equal(canResolveOrderIssue(issue), true);
  assert.equal(canResolveOrderIssue({ ...issue, canResolve: false }), false);
  assert.equal(canResolveOrderIssue({ ...issue, status: 'Closed' }), false);
});
