import { test, expect } from '@playwright/test';
import { setup, updateStatus } from './helpers/orders-workspace';
test('management uses orders only, searches Arabic codes, filters and opens details with no map action', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1100 });
  const api = await setup(page, { role: 'ManagementEmployee' });
  await expect(page.getByTestId('management-order-1051')).toBeVisible();
  expect(api.calls).toContain('orders');
  expect(api.calls).not.toContain('orders/my-deliveries');
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(page.getByText('إجمالي الطلبات', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /في الخريطة/ })).toHaveCount(0);
  await expect(page.getByTestId('management-order-1050')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/management-orders.png', fullPage: true });
  await page.getByRole('button', { name: 'بحث في الطلبات', exact: true }).click();
  await page.getByRole('textbox', { name: 'البحث في الطلبات' }).fill('١٠٥١');
  await expect(page.getByTestId('management-order-1051')).toBeVisible();
  await page.getByRole('button', { name: 'إجراءات الطلب #1051', exact: true }).click();
  const actions = page.getByTestId('order-quick-actions');
  await expect(actions.getByRole('button', { name: 'اتصال بالعميل', exact: true })).toBeDisabled();
  await actions.getByRole('button', { name: 'إغلاق إجراءات الطلب', exact: true }).click();
  await page.getByRole('button', { name: 'مسح البحث', exact: true }).click();
  await page.getByRole('button', { name: 'فلترة الحالات', exact: true }).click();
  await page.getByRole('checkbox', { name: 'حالة الطلب: عالق', exact: true }).click();
  await page.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
  await expect(page.getByTestId('management-order-1048')).toHaveCount(0);
  await page.getByRole('button', { name: 'فتح طلب #1051', exact: true }).click();
  await expect(page.getByText('العميل: أحمد علي')).toBeVisible();
  await page.getByRole('button', { name: 'حل الطلب المتعثر', exact: true }).click();
  await expect(page.getByTestId('management-status-sheet')).toBeVisible();
  expect(api.calls).not.toContain('orders/my-deliveries');
});
test('status change requires explicit review, sends the API contract and refreshes the list', async ({
  page,
}) => {
  const api = await setup(page, { role: 'ManagementEmployee' });
  await updateStatus(page, 1048);
  const sheet = page.getByTestId('management-status-sheet');
  await sheet.getByRole('radio', { name: 'خرج الى التوصيل', exact: true }).click();
  await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(
    sheet.getByRole('heading', { name: 'تأكيد تحديث الحالة', exact: true }),
  ).toBeVisible();
  expect(api.mutations).toEqual([]);
  await page.screenshot({ path: 'test-results/management-confirm.png', fullPage: true });
  await sheet.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(api.mutations).toEqual([{ targetStatus: 'Out for Delivery' }]);
  await expect(page.getByTestId('management-order-1048')).toContainText('خرج الى التوصيل');
});

test('stuck reason is required; server rejection preserves notes and requires a new selection on a small phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const api = await setup(page, {
    role: 'ManagementEmployee',
    failSave: true,
    initialStatus: 'Processing',
  });
  await page.screenshot({ path: 'test-results/management-320.png', fullPage: true });
  await updateStatus(page, 1048);
  const sheet = page.getByTestId('management-status-sheet');
  await sheet.getByRole('radio', { name: 'عالق', exact: true }).click();
  await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(sheet.getByRole('alert')).toContainText('سبب تعثر الطلب');
  await sheet.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' }).fill('العميل لا يرد');
  await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await sheet.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
  await expect(sheet.getByRole('alert')).toContainText('الخادم لا يسمح لحسابك');
  await sheet.getByRole('radio', { name: 'عالق', exact: true }).click();
  await expect(sheet.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' })).toHaveValue(
    'العميل لا يرد',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  api.recover();
  await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await sheet.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(api.mutations.at(-1)).toEqual({ targetStatus: 'Stuck', note: 'العميل لا يرد' });
});

test('a fresh terminal status prevents changing a stale list order', async ({ page }) => {
  const api = await setup(page, { role: 'ManagementEmployee', terminalDetail: true });
  await page.getByRole('button', { name: 'إجراءات الطلب #1048', exact: true }).click();
  const actions = page.getByTestId('order-quick-actions');
  await expect(actions).toContainText('هذا الطلب في حالة نهائية');
  await expect(
    actions.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }),
  ).toBeDisabled();
  expect(api.mutations).toEqual([]);
});

test('partial loading keeps honest counts and retries only the failed page', async ({ page }) => {
  const api = await setup(page, { role: 'ManagementEmployee', failNext: true });
  await expect(page.getByRole('alert')).toContainText('تعذر تحميل كل الطلبات');
  await expect(page.getByText('الأعداد والبحث ضمن الطلبات المحمّلة حتى الآن.')).toBeVisible();
  expect(api.pages).toEqual([1, 2]);
  api.recover();
  await page.getByRole('button', { name: 'إعادة المحاولة', exact: true }).click();
  await expect(page.getByTestId('management-order-1051')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(api.pages).toEqual([1, 2, 2]);
});

test('empty management list is distinct from initial failure', async ({ page }) => {
  const api = await setup(page, { role: 'ManagementEmployee', empty: true, failAll: true });
  await expect(page.getByRole('alert')).toHaveText('تعذر تحميل طلبات الإدارة.');
  api.recover();
  await page.getByRole('button', { name: 'إعادة المحاولة', exact: true }).click();
  await expect(page.getByText('لا توجد طلبات متاحة حاليًا', { exact: true })).toBeVisible();
});
