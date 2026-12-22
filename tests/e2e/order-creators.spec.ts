import { test, expect, type Page } from '@playwright/test';
// A merchant account: the owner (163) and two employees (7 and 9) share the same orders list.
const common = {
  customerName: 'عميل تجريبي',
  customerArea: 'دمشق',
  customerMobile: '0991234567',
  items: [],
  orderTotalUSD: 45,
  userId: 163,
  status: 'Processing',
  deliveryMode: 'internal',
};
const ORDERS = [
  {
    ...common,
    orderId: 201,
    createdByMerchantEmployeeId: 7,
    createdByMerchantEmployeeName: 'أحمد',
  },
  {
    ...common,
    orderId: 202,
    createdByMerchantEmployeeId: 9,
    createdByMerchantEmployeeName: 'سارة',
    deliveryMode: 'external',
    status: 'Printed Confirmed',
    oliveryOrderId: 900,
    oliverySequence: 'SEQ-9',
    oliveryStatus: 'waiting',
  },
  { ...common, orderId: 203 },
];
async function setup(page: Page, role: 'Merchant' | 'MerchantEmployee') {
  const user =
    role === 'Merchant'
      ? { userId: 163, role, accountStatus: 'Approved', firstName: 'خالد' }
      : { userId: 7, role, ownerMerchantId: 163, accountStatus: 'Approved', firstName: 'أحمد' };
  const calls: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/api/')[1];
    calls.push(path + url.search);
    const data =
      path === 'Auth/login'
        ? { user, token: 'test' }
        : path.startsWith('User/')
          ? user
          : path === 'orders/statuses'
            ? []
            : path === 'orders'
              ? { items: ORDERS, page: 1, totalPages: 1, totalCount: ORDERS.length }
              : [];
    await route.fulfill({ json: { isSuccess: true, data } });
  });
  await page.goto('/login');
  await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
  await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await page.getByRole('tab', { name: /الطلبات/ }).click();
  await expect(page.getByRole('button', { name: 'فتح طلب #201', exact: true })).toBeVisible();
  return { calls };
}
const visible = async (page: Page) => {
  const ids: number[] = [];
  for (const id of [201, 202, 203])
    if (await page.getByRole('button', { name: `فتح طلب #${id}`, exact: true }).count())
      ids.push(id);
  return ids;
};

test('merchant employee separates own orders from colleagues and sees who created each', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1300 });
  await setup(page, 'MerchantEmployee');
  await expect(page.getByTestId('order-creator-201')).toHaveText('أنشأه: أنت');
  await expect(page.getByTestId('order-creator-202')).toHaveText('أنشأه: سارة');
  await expect(page.getByTestId('order-creator-203')).toHaveText('أنشأه: التاجر (صاحب الحساب)');
  // Zuhal's shipment number sits beside the status on the card.
  await expect(page.getByTestId('shipment-reference-202')).toContainText('زحل');
  await expect(page.getByTestId('shipment-reference-202')).toContainText('#SEQ-9');
  await expect(page.getByTestId('shipment-reference-201')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/orders-creator-filter.png', animations: 'disabled' });
  await page.getByRole('radio', { name: 'طلباتي 1', exact: true }).click();
  expect(await visible(page)).toEqual([201]);
  await page.getByRole('radio', { name: 'طلبات الآخرين 2', exact: true }).click();
  expect(await visible(page)).toEqual([202, 203]);
  await page.getByRole('radio', { name: 'الكل 3', exact: true }).click();
  expect(await visible(page)).toEqual([201, 202, 203]);
});

test('merchant sees which employee created each order', async ({ page }) => {
  await setup(page, 'Merchant');
  await expect(page.getByTestId('order-creator-203')).toHaveText('أنشأه: أنت (صاحب الحساب)');
  await expect(page.getByTestId('order-creator-201')).toHaveText('أنشأه: أحمد');
  await page.getByRole('radio', { name: 'طلبات الموظفين 2', exact: true }).click();
  expect(await visible(page)).toEqual([201, 202]);
  await page.getByRole('radio', { name: 'طلباتي 1', exact: true }).click();
  expect(await visible(page)).toEqual([203]);
});

test('orders list filters by a from–to date range on the server', async ({ page }) => {
  const api = await setup(page, 'Merchant');
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  await page.getByRole('button', { name: 'تحديد فترة من تاريخ إلى تاريخ', exact: true }).click();
  const sheet = page.getByTestId('date-range-sheet');
  await sheet.getByTestId(`day-${key}`).click();
  await sheet.getByRole('button', { name: 'تطبيق الفترة', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => api.calls.some((path) => path.includes('FromDate'))).toBe(true);
  const params = new URLSearchParams(
    api.calls
      .filter((p) => p.includes('FromDate'))
      .pop()!
      .split('?')[1],
  );
  expect(new Date(params.get('FromDate')!).getDate()).toBe(today.getDate());
  expect(new Date(params.get('ToDate')!).getHours()).toBe(23);
  const before = api.calls.length;
  await page.getByRole('button', { name: 'إلغاء فلتر التاريخ', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'تحديد فترة من تاريخ إلى تاريخ', exact: true }),
  ).toBeVisible();
  // Back on the unfiltered list (served from cache or refetched without dates).
  expect(api.calls.slice(before).some((path) => path.includes('FromDate'))).toBe(false);
});
