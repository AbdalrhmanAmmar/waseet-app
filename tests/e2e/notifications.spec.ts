import { test, expect, type Page } from '@playwright/test';

// The in-app notification center against the backend contract:
// GET notifications, GET notifications/unread-count, PUT notifications/{id}/read, PUT notifications/read-all.
async function setup(page: Page, role = 'Merchant') {
  const user = { userId: 7, role, accountStatus: 'Approved', firstName: 'أحمد' };
  const state = {
    calls: [] as { method: string; path: string }[],
    items: [
      {
        notificationId: 3,
        type: 'OliveryStatusChanged',
        title: 'الطلب #21: إعادة جدولة',
        message: 'تغيرت حالة الشحنة إلى «إعادة جدولة» — السبب: العميل لا يرد',
        entityType: 'Order',
        entityId: 21,
        isRead: false,
        createdAt: new Date(Date.now() - 5 * 60000).toISOString(),
      },
      {
        notificationId: 2,
        type: 'WithdrawalApproved',
        title: 'تمت الموافقة على طلب السحب',
        message: 'تمت الموافقة على طلب السحب بقيمة 50 USD',
        entityType: 'WithdrawalRequest',
        entityId: 9,
        isRead: false,
        createdAt: new Date(Date.now() - 3 * 3600000).toISOString(),
      },
      {
        notificationId: 1,
        type: 'OrderStatusChanged',
        title: 'تم تسليم الطلب #20',
        message: 'تم التسليم للعميل',
        entityType: 'Order',
        entityId: 20,
        isRead: true,
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/api/')[1];
    state.calls.push({ method: request.method(), path });
    const reply = (data: unknown) => route.fulfill({ json: { isSuccess: true, data } });
    if (path === 'Auth/login') return reply({ user, token: 'test' });
    if (path === 'User/7') return reply(user);
    if (path === 'notifications/unread-count')
      return reply({ unreadCount: state.items.filter((item) => !item.isRead).length });
    if (path === 'notifications/read-all') {
      for (const item of state.items) item.isRead = true;
      return reply(null);
    }
    const read = /^notifications\/(\d+)\/read$/.exec(path);
    if (read) {
      const item = state.items.find((row) => row.notificationId === Number(read[1]));
      if (item) item.isRead = true;
      return reply(null);
    }
    if (path === 'notifications')
      return reply({ items: state.items, page: 1, pageSize: 20, totalCount: 3, totalPages: 1 });
    if (path === 'delivery-areas')
      return reply([{ deliveryAreaId: 1, city: 'دمشق', fee: 5, isInternalDelivery: true }]);
    if (path === 'orders/21')
      return reply({
        orderId: 21,
        customerName: 'محمد أحمد',
        customerArea: 'دمشق',
        status: 'Processing',
        orderType: 'Normal',
        olivery: null,
        items: [],
        orderTotalUSD: 35,
      });
    if (path === 'orders') return reply({ items: [], page: 1, totalPages: 1, totalCount: 0 });
    return reply([]);
  });
  await page.goto('/login');
  await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
  await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByTestId('notification-bell')).toBeVisible();
  return state;
}

test('the bell shows the unread count and the list presents each notification', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await setup(page);
  const bell = page.getByRole('button', { name: 'الإشعارات، 2 غير مقروء', exact: true });
  await expect(bell).toBeVisible();
  await bell.click();
  await expect(page.getByTestId('notifications-unread')).toHaveText('2 غير مقروء');
  const first = page.getByTestId('notification-3');
  await expect(first).toContainText('الطلب #21');
  await expect(first).toContainText('إعادة جدولة');
  await expect(first).toContainText('السبب: العميل لا يرد');
  await expect(first).toContainText('عرض الطلب');
  // A withdrawal notification is informational: it does not offer an order.
  await expect(page.getByTestId('notification-2')).not.toContainText('عرض الطلب');
  await page.screenshot({ path: 'test-results/notifications-list.png', animations: 'disabled' });
});

test('opening a notification marks it read and opens its order', async ({ page }) => {
  const api = await setup(page);
  await page.getByTestId('notification-bell').click();
  await page.getByTestId('notification-3').click();
  await expect(page.getByText('العميل: محمد أحمد', { exact: true })).toBeVisible();
  expect(api.calls).toContainEqual({ method: 'PUT', path: 'notifications/3/read' });
  // Already-read notifications are not re-sent to the server.
  expect(api.calls.filter((call) => call.path === 'notifications/1/read')).toHaveLength(0);
});

test('mark all as read clears the unread count everywhere', async ({ page }) => {
  const api = await setup(page);
  await page.getByTestId('notification-bell').click();
  await page.getByRole('button', { name: 'تعليم كل الإشعارات كمقروءة', exact: true }).click();
  await expect(page.getByTestId('notifications-unread')).toHaveText('كل الإشعارات مقروءة');
  await expect(
    page.getByRole('button', { name: 'تعليم كل الإشعارات كمقروءة', exact: true }),
  ).toHaveCount(0);
  expect(api.calls).toContainEqual({ method: 'PUT', path: 'notifications/read-all' });
});

for (const role of ['ManagementEmployee', 'DeliveryAgent'] as const)
  test(`${role}: the bell is on the orders workspace too`, async ({ page }) => {
    await setup(page, role);
    await expect(
      page.getByRole('button', { name: 'الإشعارات، 2 غير مقروء', exact: true }),
    ).toBeVisible();
  });

test('the web build never tries to register a device for push', async ({ page }) => {
  const api = await setup(page);
  await page.getByTestId('notification-bell').click();
  await expect(page.getByTestId('notification-3')).toBeVisible();
  expect(api.calls.some((call) => call.path.startsWith('notifications/push/'))).toBe(false);
});
