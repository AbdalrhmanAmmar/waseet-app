import { test, expect, type Page } from '@playwright/test';
// One of each outcome a merchant's orders can reach, internal (local status) and
// external (Olivery state); repeated to fill the period.
const OUTCOME_ROWS: Record<string, unknown>[] = [
  { status: 'Processing' },
  { status: 'Processing' },
  { status: 'Delivered' },
  { status: 'Completed' },
  { status: 'Printed Confirmed', oliveryStatus: 'delivered' },
  { status: 'In_Company', oliveryStatus: 'paid' },
  { status: 'Refused on Delivery' },
  { status: 'Printed Confirmed', oliveryStatus: 'rejected' },
  { status: 'Stuck' },
  { status: 'Cancelled' },
  { status: 'Cancelled', oliveryStatus: 'canceled' },
  { status: 'Postponed' },
  { status: 'Printed Confirmed', oliveryStatus: 'reschedule' },
  { status: 'Out for Delivery' },
];
async function setup(page: Page, role = 'Merchant') {
  const user = { userId: 7, role, firstName: 'أحمد', accountStatus: 'Approved' };
  const state = {
    balance: null as number | null,
    failProfile: false,
    failActivity: false,
    incomplete: false,
    empty: false,
    calls: [] as string[],
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/api/')[1];
    state.calls.push(path + url.search);
    if (path === 'Auth/login')
      return route.fulfill({
        json: { data: { user, token: 'test-session', dollarBalance: '1250.00' } },
      });
    if (path === 'User/7')
      return route.fulfill(
        state.failProfile
          ? { status: 503, json: { message: 'offline' } }
          : { json: { data: { ...user, dollarBalance: state.balance } } },
      );
    if (path === 'orders') {
      const dated = url.searchParams.get('FromDate');
      const status = url.searchParams.get('Status');
      // The summary loads 100 per page: with dates for a period, without them for all orders.
      if (dated || url.searchParams.get('pageSize') === '100') {
        if (state.failActivity) return route.fulfill({ status: 503, json: { message: 'offline' } });
        const weekAgo = new Date();
        weekAgo.setHours(0, 0, 0, 0);
        weekAgo.setDate(weekAgo.getDate() - 6);
        const from = dated ?? weekAgo.toISOString();
        // Spread the orders over the requested period, whatever its length.
        const span = dated
          ? Math.max(
              1,
              Math.round(
                (new Date(url.searchParams.get('ToDate')!).getTime() - new Date(from).getTime()) /
                  86400000,
              ),
            )
          : 7;
        const records = Array.from({ length: state.empty ? 0 : 28 }, (_, i) => ({
          orderId: 1000 + i,
          customerName: 'عميل',
          orderType: 'Normal',
          ...OUTCOME_ROWS[i % OUTCOME_ROWS.length],
          createdAt: new Date(
            new Date(from).getTime() + (i % Math.min(7, span)) * 86400000 + 3600000,
          ).toISOString(),
        }));
        const pageNumber = Number(url.searchParams.get('page'));
        return route.fulfill({
          json: {
            data: {
              items: state.incomplete
                ? records.slice(0, 2)
                : pageNumber === 1
                  ? records.slice(0, 14)
                  : records.slice(14),
              page: pageNumber,
              totalCount: records.length,
              totalPages: state.empty ? 1 : 2,
            },
          },
        });
      }
      const items = state.empty
        ? []
        : [
            {
              orderId: 1048,
              customerName: 'سارة أحمد',
              orderTotalUSD: 70,
              status: status ?? 'Processing',
              createdAt: new Date().toISOString(),
            },
            {
              orderId: 1047,
              customerName: 'محمد علي',
              orderTotalUSD: 45,
              status: 'Out for Delivery',
              createdAt: new Date().toISOString(),
            },
            {
              orderId: 1046,
              customerName: 'نور خالد',
              orderTotalUSD: 110,
              status: 'Delivered',
              createdAt: new Date().toISOString(),
            },
          ];
      const size = Number(url.searchParams.get('pageSize'));
      return route.fulfill({
        json: {
          data: {
            items: size === 1 ? items.slice(0, 1) : items,
            page: 1,
            totalPages: state.empty ? 1 : 128,
            totalCount: state.empty
              ? 0
              : status === 'Processing'
                ? 24
                : status === 'Delivered'
                  ? 104
                  : 128,
          },
        },
      });
    }
    const detail = /^orders\/(\d+)$/.exec(path);
    if (detail)
      return route.fulfill({
        json: {
          data: {
            orderId: Number(detail[1]),
            customerName: detail[1] === '1048' ? 'سارة أحمد' : 'عميل',
            status: 'Processing',
            orderType: 'Normal',
            customerArea: 'دمشق',
            olivery: null,
            items: [],
            orderTotalUSD: 70,
          },
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto('/login');
  await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
  await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'نظرة على حسابك' })).toBeVisible();
  return state;
}
test('merchant home retains login balance, refreshes zero, hides amount and removes catalog', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const state = await setup(page);
  await expect(page.getByTestId('balance-amount')).toHaveText('1,250.00 USD');
  await expect(page.getByText('آخر رصيد معروف', { exact: true })).toBeVisible();
  await expect(page.getByText('اكتشف المنتجات')).toHaveCount(0);
  expect(state.calls.some((path) => path.startsWith('Product/'))).toBe(false);
  await page.getByRole('button', { name: 'إخفاء الرصيد' }).click();
  await expect(page.getByTestId('balance-amount')).toHaveText('••••••');
  await page.getByRole('button', { name: 'إظهار الرصيد' }).click();
  state.balance = 0;
  await page.getByRole('button', { name: 'تحديث الرصيد' }).click();
  await expect(page.getByTestId('balance-amount')).toHaveText('0.00 USD');
  await expect(page.getByText('رصيد حسابك', { exact: true })).toBeVisible();
  state.failProfile = true;
  await page.getByRole('button', { name: 'تحديث الرصيد' }).click();
  await expect(page.getByText('تعذر تحديث الرصيد. اضغط التحديث للمحاولة.')).toBeVisible();
  await expect(page.getByTestId('balance-amount')).toHaveText('0.00 USD');
  await page.getByRole('button', { name: 'فتح حسابي' }).click();
  await expect(page.getByTestId('profile-content').getByTestId('balance-amount')).toHaveText(
    '0.00 USD',
  );
  expect(errors).toEqual([]);
});
test('home charts load all pages, switch periods, show exact counts and open orders', async ({
  page,
}) => {
  const state = await setup(page);
  state.balance = 1250;
  await page.getByRole('button', { name: 'تحديث الرصيد' }).click();
  await expect(page.getByTestId('period-total')).toHaveText('28 طلبًا');
  // The summary opens on every order of the account, like the dashboard; no dates are sent.
  await expect(
    page.getByTestId('order-counters').getByText('كل الفترات', { exact: true }),
  ).toBeVisible();
  expect(state.calls.some((path) => path.includes('pageSize=100'))).toBe(true);
  expect(state.calls.some((path) => path.includes('FromDate'))).toBe(false);
  await expect(page.getByTestId('period-label')).toContainText('آخر 30 يومًا');
  for (const [title, count] of [
    ['إجمالي الطلبات', 28],
    ['قيد المعالجة', 4],
    ['المؤكد', 0],
    ['جاري التوصيل', 2],
    ['تم التسليم', 4],
    ['المكتمل', 4],
    ['مرفوض', 4],
    ['عالق', 2],
    ['ملغي', 4],
    ['مؤجل', 4],
  ] as const)
    await expect(
      page.getByRole('button', { name: `${title}: ${count}`, exact: true }),
    ).toBeVisible();
  expect(state.calls.some((path) => path.includes('page=2'))).toBe(true);
  // Counters come from the fully loaded period, never from Order.Status-only server filters.
  expect(state.calls.some((path) => path.includes('Status='))).toBe(false);
  // A counter with nothing in it cannot be opened.
  await expect(page.getByRole('button', { name: 'المؤكد: 0', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'تم التسليم: 4', exact: true }).click();
  const sheet = page.getByTestId('outcome-sheet');
  await expect(sheet.getByRole('button', { name: /^فتح طلب #/ })).toHaveCount(4);
  await expect(sheet.getByText('تم التسليم', { exact: true })).toHaveCount(4);
  await page.screenshot({ path: 'test-results/home-delivered-sheet.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'إغلاق قائمة الطلبات', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 1550 });
  await page.screenshot({
    path: 'test-results/home-dashboard.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  // All four secondary counters share one row even at 320px.
  const tops = await Promise.all(
    ['مرفوض', 'عالق', 'ملغي', 'مؤجل'].map(async (title) =>
      Math.round(
        (await page.getByRole('button', { name: new RegExp(`^${title}: `) }).boundingBox())!.y,
      ),
    ),
  );
  expect(new Set(tops).size).toBe(1);
  await page.screenshot({ path: 'test-results/home-merchant-320.png', fullPage: true });
  await page.getByRole('button', { name: 'آخر 30 أيام', exact: true }).click();
  await expect(page.getByTestId('period-total')).toHaveText('28 طلبًا');
  await expect(page.getByText('اسحب الرسم أفقيًا، واضغط على اليوم لعرض تفاصيله')).toBeVisible();
  await page
    .getByTestId('order-activity')
    .getByRole('button', { name: /: 4 طلب/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'فتح طلب #1048', exact: true }).click();
  await expect(page.getByText('العميل: سارة أحمد')).toBeVisible();
});
test('failed or incomplete chart shows no partial totals and can recover', async ({ page }) => {
  const state = await setup(page);
  await expect(page.getByTestId('period-total')).toBeVisible();
  state.failActivity = true;
  await page.getByRole('button', { name: 'آخر 30 أيام', exact: true }).click();
  await expect(
    page.getByText('تعذر تحميل بيانات الفترة كاملة. أعد المحاولة لعرض رسم دقيق.'),
  ).toBeVisible();
  await expect(page.getByTestId('period-total')).toHaveCount(0);
  state.failActivity = false;
  state.incomplete = true;
  await page.getByRole('button', { name: 'إعادة تحميل الرسم' }).click();
  await expect(
    page.getByText('تعذر تحميل بيانات الفترة كاملة. أعد المحاولة لعرض رسم دقيق.'),
  ).toBeVisible();
  state.incomplete = false;
  await page.getByRole('button', { name: 'إعادة تحميل الرسم' }).click();
  await expect(page.getByTestId('period-total')).toHaveText('28 طلبًا');
});
test('sales home at 320px has no wallet and supports empty activity and new order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const state = await setup(page, 'SalesEmployee');
  await expect(page.getByTestId('balance-card')).toHaveCount(0);
  state.empty = true;
  await page.getByRole('button', { name: 'آخر 30 أيام', exact: true }).click();
  await expect(page.getByText('لا توجد طلبات في هذه الفترة')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: 'test-results/home-sales-320.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'إنشاء طلب جديد', exact: true }).click();
  await expect(page).toHaveURL(/\/sales-employee\/create-order/);
});

test('summary and chart follow a custom from–to period', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1400 });
  const state = await setup(page);
  const key = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - 2);
  const otherMonth = start.getMonth() !== today.getMonth();
  await page.getByRole('button', { name: 'اختيار فترة من تاريخ إلى تاريخ', exact: true }).click();
  const sheet = page.getByTestId('date-range-sheet');
  await expect(sheet.getByRole('button', { name: 'تطبيق الفترة', exact: true })).toBeDisabled();
  if (otherMonth) await sheet.getByRole('button', { name: 'الشهر السابق', exact: true }).click();
  await sheet.getByTestId(`day-${key(start)}`).click();
  if (otherMonth) await sheet.getByRole('button', { name: 'الشهر التالي', exact: true }).click();
  await sheet.getByTestId(`day-${key(today)}`).click();
  await expect(sheet.getByText(/3 يومًا/)).toBeVisible();
  await page.screenshot({ path: 'test-results/home-date-range.png', animations: 'disabled' });
  await sheet.getByRole('button', { name: 'تطبيق الفترة', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('period-total')).toHaveText('28 طلبًا');
  await expect(page.getByTestId('period-label')).toContainText('من ');
  await expect(page.getByRole('button', { name: 'إجمالي الطلبات: 28', exact: true })).toBeVisible();
  // The API was asked for exactly the chosen days (local start of the first, end of the last).
  const asked = state.calls
    .filter((path) => path.includes('FromDate'))
    .map((path) => new URLSearchParams(path.split('?')[1]));
  const last = asked[asked.length - 1];
  expect(key(new Date(last.get('FromDate')!))).toBe(key(start));
  expect(key(new Date(last.get('ToDate')!))).toBe(key(today));
  // Back to a rolling window.
  await page.getByRole('button', { name: 'آخر 7 أيام', exact: true }).click();
  await expect(page.getByTestId('period-label')).toContainText('آخر 7 أيام');
});
