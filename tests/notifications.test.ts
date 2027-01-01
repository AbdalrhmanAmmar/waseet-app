import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeNotification,
  notificationKind,
  notificationOrderId,
  notificationTime,
  presentNotification,
  pushPayload,
  readNotificationPage,
  readUnreadCount,
} from '../src/domain/notifications';

const row = {
  notificationId: 12,
  type: 'OliveryStatusChanged',
  title: 'الطلب #763549: إعادة جدولة',
  message: 'تغيرت حالة الشحنة إلى «إعادة جدولة» — السبب: العميل لا يرد',
  entityType: 'Order',
  entityId: 763549,
  isRead: false,
  createdAt: '2026-12-22T10:00:00Z',
};

test('notification pages are read from an envelope, a bare page or a bare list', () => {
  const page = {
    items: [row, row, { id: 13, title: 'ترحيب' }, { title: 'بلا معرف' }],
    totalCount: 40,
    page: 2,
    pageSize: 20,
    totalPages: 2,
  };
  for (const body of [page, { isSuccess: true, data: page }, { data: page }]) {
    const read = readNotificationPage(body, 2, 20);
    // Duplicates and rows without an id are dropped.
    assert.deepEqual(
      read.items.map((item) => item.id),
      [12, 13],
    );
    assert.equal(read.totalCount, 40);
    assert.equal(read.page, 2);
    assert.equal(read.totalPages, 2);
  }
  const bare = readNotificationPage([row], 1, 20);
  assert.equal(bare.items.length, 1);
  assert.equal(bare.totalPages, 1);
  assert.equal(readNotificationPage(null).items.length, 0);
  // Field names in any casing, including snake_case.
  const snake = normalizeNotification({
    ID: 7,
    Title: 'x',
    is_read: true,
    entity_type: 'Order',
    entity_id: '55',
    created_at: 'bad',
  });
  assert.deepEqual(
    [snake?.id, snake?.isRead, snake?.entityType, snake?.entityId, snake?.createdAt],
    [7, true, 'Order', 55, ''],
  );
});

test('unread count accepts a number, a string or a wrapped object', () => {
  for (const body of [
    5,
    '5',
    { data: 5 },
    { isSuccess: true, data: { unreadCount: 5 } },
    { count: 5 },
  ])
    assert.equal(readUnreadCount(body), 5, JSON.stringify(body));
  for (const body of [null, {}, { data: -2 }, 'x']) assert.equal(readUnreadCount(body), 0);
});

test('a notification reads as a subject, a status and one line of detail', () => {
  const item = normalizeNotification(row)!;
  const view = presentNotification(item);
  assert.equal(view.subject, 'الطلب #763549');
  assert.equal(view.status, 'إعادة جدولة');
  assert.equal(view.detail, 'السبب: العميل لا يرد');
  assert.equal(view.tone, 'info');
  assert.equal(view.kind, 'olivery');
  const cancelled = presentNotification(
    normalizeNotification({
      id: 1,
      type: 'OrderStatusChanged',
      title: 'تم إلغاء الطلب',
      message: 'ألغي طلبك',
      entityType: 'Order',
      entityId: 5,
    })!,
  );
  assert.equal(cancelled.tone, 'danger');
  assert.equal(cancelled.kind, 'order');
  assert.equal(cancelled.detail, 'ألغي طلبك');
  assert.equal(
    notificationKind({ type: 'WithdrawalApproved', entityType: 'WithdrawalRequest' }),
    'withdrawal',
  );
  assert.equal(notificationKind({ type: 'Welcome', entityType: null }), 'general');
});

test('only order notifications lead to an order', () => {
  assert.equal(notificationOrderId(normalizeNotification(row)!), 763549);
  assert.equal(notificationOrderId({ entityType: 'WithdrawalRequest', entityId: 9 }), null);
  assert.equal(notificationOrderId({ entityType: 'order', entityId: '44' }), 44);
  // Push payloads may name the order directly, or only by type.
  assert.equal(notificationOrderId({ orderId: '763549' }), 763549);
  assert.equal(notificationOrderId({ type: 'OrderStatusChanged', entityId: 12 }), 12);
  assert.equal(notificationOrderId({ type: 'Welcome', entityId: 12 }), null);
  assert.equal(notificationOrderId({}), null);
});

test('a tapped push yields its custom fields from content data or the raw iOS payload', () => {
  // FCM on iOS: custom keys sit at the top level of the APNs payload, next to `aps`.
  const ios = pushPayload({
    notification: {
      request: {
        content: { data: null },
        trigger: { payload: { aps: { alert: 'x' }, entityType: 'Order', entityId: '77' } },
      },
    },
  });
  assert.equal(notificationOrderId(ios), 77);
  const android = pushPayload({
    notification: { request: { content: { data: { orderId: 88 } }, trigger: null } },
  });
  assert.equal(notificationOrderId(android), 88);
  // FCM on Android, tapped while the app was closed: the data payload is on the remote message.
  const androidClosed = pushPayload({
    notification: {
      request: {
        content: { data: {} },
        trigger: { type: 'push', remoteMessage: { data: { entityType: 'Order', entityId: '91' } } },
      },
    },
  });
  assert.equal(notificationOrderId(androidClosed), 91);
  assert.deepEqual(pushPayload({}), {});
});

test('notification time is relative when recent and a date when old', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  assert.equal(notificationTime('2026-12-22T11:59:40Z', now), 'الآن');
  assert.equal(notificationTime('2026-12-22T11:30:00Z', now), 'منذ 30 د');
  assert.equal(notificationTime('2026-12-22T07:00:00Z', now), 'منذ 5 س');
  assert.equal(notificationTime('2026-12-19T12:00:00Z', now), 'منذ 3 ي');
  assert.match(notificationTime('2026-11-01T12:00:00Z', now), /\S/);
  assert.equal(notificationTime('', now), '');
});
