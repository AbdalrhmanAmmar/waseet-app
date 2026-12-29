import { test, expect, type Page } from '@playwright/test';
// The orders list card, its ⋮ quick actions, the toolbar and the archive (merchant account).
const common = {
  customerName: 'عميل تجريبي',
  customerArea: 'دمشق',
  customerAddress: 'شارع بغداد، بناء 4',
  customerMobile: '0991234567',
  items: [],
  userId: 163,
  createdAt: '2026-12-20T10:00:00Z',
};
const ORDERS = [
  {
    ...common,
    orderId: 301,
    deliveryMode: 'internal',
    status: 'Processing',
    orderTotalUSD: 45,
    deliveryFee: 5,
    totalMerchantProfitUSD: 12,
    note: 'التسليم بعد العصر',
  },
  {
    ...common,
    orderId: 302,
    deliveryMode: 'external',
    status: 'Printed Confirmed',
    orderTotalUSD: 30,
    deliveryFee: 4,
    oliveryOrderId: 900,
    oliverySequence: 'SEQ-9',
    oliveryStatus: 'waiting',
  },
  { ...common, orderId: 303, deliveryMode: 'internal', status: 'Cancelled', orderTotalUSD: 20 },
];
async function setup(page: Page) {
  const user = { userId: 163, role: 'Merchant', accountStatus: 'Approved', firstName: 'خالد' };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const captured: string[] = [];
    Object.assign(window, { openedLinks: captured });
    window.open = ((url: string | URL) => {
      captured.push(String(url));
      return null;
    }) as typeof window.open;
  });
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.split('/api/')[1];
    const one = ORDERS.find((order) => path === `orders/${order.orderId}`);
    const data =
      path === 'Auth/login'
        ? { user, token: 'test' }
        : path.startsWith('User/')
          ? user
          : one
            ? one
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
  await expect(page.getByTestId('order-card-301')).toBeVisible();
}
const links = (page: Page) =>
  page.evaluate(() => (window as unknown as { openedLinks: string[] }).openedLinks);

test('the card shows fee, collection, net and the merchant profit; copy and quick actions work', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 1200 });
  await setup(page);
  const card = page.getByTestId('order-card-301');
  await expect(card.getByLabel('رسوم التوصيل: 5 USD')).toBeVisible();
  await expect(card.getByLabel('إجمالي التحصيل: 45 USD')).toBeVisible();
  await expect(card.getByLabel('صافي التحصيل: 40 USD')).toBeVisible();
  await expect(card).toContainText('ربحك');
  await expect(page.getByTestId('order-card-note-301')).toHaveText('التسليم بعد العصر');
  await expect(card.getByLabel('حالة الطلب قيد المعالجة')).toBeVisible();
  // Zuhal's shipment number, copied with one tap.
  await expect(page.getByTestId('shipment-reference-302')).toContainText('SEQ-9');
  await page.getByRole('button', { name: 'نسخ رقم شحنة زحل', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('SEQ-9');
  await expect(
    page.getByRole('button', { name: 'تم نسخ رقم شحنة زحل', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/order-card-merchant.png', fullPage: true });

  await page.getByRole('button', { name: 'إجراءات الطلب #301', exact: true }).click();
  const actions = page.getByTestId('order-quick-actions');
  for (const label of ['فتح التفاصيل', 'تعديل الطلب', 'تحديث حالة الطلب', 'البوليصة'])
    await expect(actions.getByRole('button', { name: label, exact: true })).toBeVisible();
  await actions.getByRole('button', { name: 'واتساب العميل', exact: true }).click();
  await expect.poll(() => links(page)).toContain('https://wa.me/963991234567');
  await actions.getByRole('button', { name: 'نسخ بيانات الطلب', exact: true }).click();
  await expect(actions).toContainText('تم نسخ بيانات الطلب.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('طلب #301');
  expect(copied).toContain('0991234567');
  expect(copied).toContain('التسليم بعد العصر');
  await page.screenshot({ path: 'test-results/order-quick-actions.png' });
  await actions.getByRole('button', { name: 'فتح التفاصيل', exact: true }).click();
  await expect(actions).toHaveCount(0);
  await expect(page).toHaveURL(/id=301/);
});

test('finished orders wait in the archive; search and filter chips narrow the list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await setup(page);
  await expect(page.getByLabel('عدد الطلبات 2', { exact: true })).toBeVisible();
  await expect(page.getByTestId('order-card-303')).toHaveCount(0);
  await page.getByRole('switch', { name: 'عرض الأرشيف: الطلبات المنتهية' }).click();
  await expect(page.getByTestId('order-card-303')).toBeVisible();
  await expect(page.getByTestId('order-card-301')).toHaveCount(0);
  await expect(page.getByLabel('عدد الطلبات 1', { exact: true })).toBeVisible();
  await page.getByRole('switch', { name: 'عرض الأرشيف: الطلبات المنتهية' }).click();

  await page.getByRole('button', { name: 'بحث في الطلبات', exact: true }).click();
  await page.getByRole('textbox', { name: 'البحث في الطلبات' }).fill('٣٠٢');
  await expect(page.getByTestId('order-card-302')).toBeVisible();
  await expect(page.getByTestId('order-card-301')).toHaveCount(0);
  await page.getByRole('button', { name: 'مسح البحث', exact: true }).click();

  await page.getByRole('button', { name: 'فلترة الحالات', exact: true }).click();
  const filters = page.getByTestId('order-filters-sheet');
  await filters.getByRole('button', { name: 'نوع التوصيل داخلي', exact: true }).click();
  await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
  await expect(page.getByRole('button', { name: 'فلترة الحالات (1)', exact: true })).toBeVisible();
  await expect(page.getByTestId('order-card-302')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/order-toolbar-320.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'إزالة فلتر داخلي', exact: true }).click();
  await expect(page.getByTestId('order-card-302')).toBeVisible();
});
