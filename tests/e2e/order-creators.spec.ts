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
const EMPLOYEES = [
  { userId: 7, firstName: 'أحمد', role: 'MerchantEmployee', ownerMerchantId: 163 },
  { userId: 9, firstName: 'سارة', role: 'MerchantEmployee', ownerMerchantId: 163 },
  // No orders yet: only the owner's employee list knows her.
  { userId: 12, firstName: 'ليلى', role: 'MerchantEmployee', ownerMerchantId: 163 },
];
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
  {
    ...common,
    orderId: 203,
    createdByMerchantEmployeeId: null,
    createdByMerchantEmployeeName: null,
  },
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
    // The server filters by the creating employee's id or (partial) name.
    const byId = url.searchParams.get('CreatedByMerchantEmployeeId');
    const byName = url.searchParams.get('MerchantEmployeeName');
    const items = ORDERS.filter(
      (order) =>
        (!byId || String(order.createdByMerchantEmployeeId) === byId) &&
        (!byName || (order.createdByMerchantEmployeeName ?? '').includes(byName)),
    );
    const data =
      path === 'Auth/login'
        ? { user, token: 'test' }
        : path === 'User/employees'
          ? EMPLOYEES
          : path.startsWith('User/')
            ? user
            : path === 'orders/statuses'
              ? []
              : path === 'orders'
                ? { items, page: 1, totalPages: 1, totalCount: items.length }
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

// The sheet has two steps: all / mine / (the owner's) / "طلبات الموظفين", which opens every
// employee or one by name. `employees` says the option lives on the second step.
// The creator row lives in the filters sheet; it opens the creator sheet in its place.
const openCreator = async (page: Page, current: string) => {
  await page.getByRole('button', { name: /^فلترة الحالات/ }).click();
  await page
    .getByTestId('order-filters-sheet')
    .getByRole('button', { name: `منشئ الطلب: ${current}، اضغط للتغيير`, exact: true })
    .click();
};
const pickCreator = async (page: Page, current: string, option: string, employees = false) => {
  await openCreator(page, current);
  const sheet = page.getByTestId('creator-filter-sheet');
  const back = sheet.getByRole('button', { name: 'رجوع لاختيارات منشئ الطلب', exact: true });
  if (employees && !(await back.count()))
    await sheet.getByRole('button', { name: /^طلبات الموظفين/ }).click();
  if (!employees && (await back.count())) await back.click();
  await sheet.getByRole('radio', { name: option, exact: true }).click();
  await expect(sheet).toHaveCount(0);
};
const lastOrdersCall = (calls: string[]) =>
  new URLSearchParams(
    calls
      .filter((path) => path.startsWith('orders?'))
      .pop()!
      .split('?')[1],
  );

test('merchant employee filters orders by any employee name and sees who created each', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1300 });
  const api = await setup(page, 'MerchantEmployee');
  await expect(page.getByTestId('order-creator-201')).toHaveText('أنشأه: أنت');
  await expect(page.getByTestId('order-creator-202')).toHaveText('أنشأه: سارة');
  await expect(page.getByTestId('order-creator-203')).toHaveText('أنشأه: التاجر (صاحب الحساب)');
  // Zuhal's shipment number sits beside the status on the card.
  await expect(page.getByTestId('shipment-reference-202')).toContainText('زحل');
  await expect(page.getByTestId('shipment-reference-202')).toContainText('#SEQ-9');
  await expect(page.getByTestId('shipment-reference-201')).toHaveCount(0);
  // An employee cannot read the owner's employee list: names come from the orders.
  expect(api.calls.some((path) => path.startsWith('User/employees'))).toBe(false);

  await pickCreator(page, 'كل الطلبات', 'سارة', true);
  await expect.poll(async () => visible(page)).toEqual([202]);
  expect(lastOrdersCall(api.calls).get('CreatedByMerchantEmployeeId')).toBe('9');
  await page.screenshot({ path: 'test-results/orders-creator-filter.png', animations: 'disabled' });

  // Colleagues' names stay in the picker while one of them is selected.
  await pickCreator(page, 'سارة', 'أنا (أحمد)', true);
  await expect.poll(async () => visible(page)).toEqual([201]);
  await pickCreator(page, 'طلباتي', 'طلبات صاحب الحساب');
  await expect.poll(async () => visible(page)).toEqual([203]);
  // Every employee: everything but the owner's own orders.
  await pickCreator(page, 'صاحب الحساب', 'كل الموظفين', true);
  await expect.poll(async () => visible(page)).toEqual([201, 202]);
  await pickCreator(page, 'كل الموظفين', 'طلباتي');
  await expect.poll(async () => visible(page)).toEqual([201]);

  // A typed name goes to the server as MerchantEmployeeName.
  await openCreator(page, 'طلباتي');
  const sheet = page.getByTestId('creator-filter-sheet');
  await sheet.getByRole('button', { name: 'طلبات الموظفين', exact: true }).click();
  await sheet.getByLabel('ابحث باسم الموظف').fill('سار');
  await page.screenshot({ path: 'test-results/orders-creator-sheet.png', animations: 'disabled' });
  await sheet.getByRole('radio', { name: 'كل موظف اسمه يحتوي «سار»', exact: true }).click();
  await expect.poll(async () => visible(page)).toEqual([202]);
  expect(lastOrdersCall(api.calls).get('MerchantEmployeeName')).toBe('سار');

  await page.getByRole('button', { name: /^إزالة فلتر منشئ الطلب: / }).click();
  await expect.poll(async () => visible(page)).toEqual([201, 202, 203]);
});

test('merchant picks all orders, their own, every employee, or one employee from the list', async ({
  page,
}) => {
  await setup(page, 'Merchant');
  await expect(page.getByTestId('order-creator-203')).toHaveText('أنشأه: أنت (صاحب الحساب)');
  await expect(page.getByTestId('order-creator-201')).toHaveText('أنشأه: أحمد');
  // First step: all orders, mine, or the employees' orders (which opens the employee list).
  await openCreator(page, 'كل الطلبات');
  const sheet = page.getByTestId('creator-filter-sheet');
  await expect(sheet.getByRole('radio')).toHaveCount(2);
  await expect(sheet.getByRole('radio', { name: 'كل الطلبات', exact: true })).toBeVisible();
  await expect(sheet.getByRole('radio', { name: 'طلباتي', exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'طلبات الموظفين', exact: true })).toBeVisible();
  await expect(sheet.getByText('كل الموظفين', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/orders-creator-main.png', animations: 'disabled' });
  await sheet.getByRole('button', { name: 'طلبات الموظفين', exact: true }).click();
  await expect(sheet.getByRole('radio', { name: 'كل الموظفين', exact: true })).toBeVisible();
  await page.screenshot({
    path: 'test-results/orders-creator-employees.png',
    animations: 'disabled',
  });
  await sheet.getByRole('radio', { name: 'أحمد', exact: true }).click();
  await expect.poll(async () => visible(page)).toEqual([201]);
  await pickCreator(page, 'أحمد', 'ليلى', true);
  await expect(page.getByText('لا توجد طلبات مطابقة')).toBeVisible();
  await pickCreator(page, 'ليلى', 'كل الموظفين', true);
  await expect.poll(async () => visible(page)).toEqual([201, 202]);
  await pickCreator(page, 'كل الموظفين', 'طلباتي');
  await expect.poll(async () => visible(page)).toEqual([203]);
  await pickCreator(page, 'طلباتي', 'كل الطلبات');
  await expect.poll(async () => visible(page)).toEqual([201, 202, 203]);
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
