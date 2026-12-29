import { test, expect } from '@playwright/test';
for (const role of ['Merchant', 'SalesEmployee', 'ManagementEmployee', 'DeliveryAgent']) {
  test(`${role}: delivery types, independent statuses and multi-select filters`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const user = {
      userId: 7,
      role,
      accountStatus: 'Approved',
      firstName: 'أحمد',
      dollarBalance: 10,
    };
    const common = {
      customerName: 'عميل تجريبي',
      customerArea: 'دمشق',
      customerMobile: '0991234567',
      items: [],
      orderTotalUSD: 45,
    };
    const orders = [
      { ...common, orderId: 101, deliveryMode: 'internal', status: 'Ready for Dispatch' },
      {
        ...common,
        orderId: 102,
        deliveryMode: 'external',
        status: 'Printed Confirmed',
        oliveryStatus: 'تم التسليم ويوجد مرتجع',
        deliveryStatus: null,
      },
      {
        ...common,
        orderId: 103,
        deliveryMode: 'external',
        status: 'Confirmed',
        oliveryStatus: 'بالانتظار',
      },
      {
        ...common,
        orderId: 104,
        deliveryType: 'AlBasha',
        status: 'Confirmed',
        alBashaStatus: 'قيد التوصيل',
        alBashaReference: 'BSH-1',
      },
      {
        ...common,
        orderId: 105,
        deliveryType: 'AlBasha',
        status: 'Delivered',
        alBashaStatus: 'تم التسليم',
        alBashaReference: 'BSH-2',
      },
    ];
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.split('/api/')[1];
      const data =
        path === 'Auth/login'
          ? { user, token: 'test' }
          : path === 'User/7'
            ? user
            : path === 'orders/statuses'
              ? []
              : path.startsWith('orders')
                ? { items: orders, page: 1, totalPages: 1, totalCount: 5 }
                : [];
      await route.fulfill({ json: { isSuccess: true, data } });
    });
    await page.goto('/login');
    await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
    await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
    await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
    await page.getByRole('tab', { name: /الطلبات/ }).click();
    const open = (id: number) => page.getByRole('button', { name: `فتح طلب #${id}`, exact: true });
    const card = (id: number) => page.getByTestId(new RegExp(`(^order-card|-order)-${id}$`));
    const filters = page.getByTestId('order-filters-sheet');
    // Delivery types live in the filters sheet; the active one shows as a chip under the toolbar.
    await page.getByRole('button', { name: 'فلترة الحالات', exact: true }).click();
    await filters.getByRole('button', { name: 'نوع التوصيل زحل', exact: true }).click();
    await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
    await expect(page.getByRole('button', { name: 'إزالة فلتر زحل', exact: true })).toBeVisible();
    await expect(open(101)).toHaveCount(0);
    // Al Basha orders have their own tab, never Zuhal's.
    await expect(open(104)).toHaveCount(0);
    // The card shows the Waseet status as its badge and Zuhal's own status under it.
    await expect(card(102)).toContainText('تم التسليم مع إرجاع جزئي');
    await expect(card(102).getByText('مطبوع مؤكد', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^فلترة الحالات/ }).click();
    await filters.getByLabel('البحث في الحالات').fill('إرجاع جزئي');
    await filters
      .getByRole('checkbox', { name: 'حالة زحل: تم التسليم مع إرجاع جزئي', exact: true })
      .click();
    await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
    await expect(open(103)).toHaveCount(0);
    await expect(open(102)).toBeVisible();
    await page.getByRole('button', { name: /^فلترة الحالات/ }).click();
    await filters.getByRole('button', { name: 'نوع التوصيل داخلي', exact: true }).click();
    await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
    await expect(open(101)).toBeVisible();
    await expect(card(101).getByText('جاهز للتوصيل', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: /^فلترة الحالات/ }).click();
    await filters.getByRole('button', { name: 'نوع التوصيل الباشا', exact: true }).click();
    // Al Basha's own wording, taken from its orders, then the Waseet status.
    await expect(
      filters.getByRole('checkbox', { name: 'حالة الباشا: تم التسليم', exact: true }),
    ).toBeVisible();
    await expect(
      filters.getByRole('checkbox', { name: 'حالة الطلب داخل الوسيط الذكي: مؤكد', exact: true }),
    ).toBeVisible();
    if (role === 'Merchant')
      await page.screenshot({ path: 'test-results/order-types-albasha-filter.png' });
    await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
    await expect(open(104)).toBeVisible();
    await expect(open(105)).toBeVisible();
    for (const id of [101, 102, 103]) await expect(open(id)).toHaveCount(0);
    await page.getByRole('button', { name: /^فلترة الحالات/ }).click();
    await filters.getByRole('checkbox', { name: 'حالة الباشا: قيد التوصيل', exact: true }).click();
    await filters.getByRole('button', { name: 'عرض النتائج', exact: true }).click();
    await expect(open(104)).toBeVisible();
    await expect(open(105)).toHaveCount(0);
    await page.getByRole('button', { name: 'إزالة فلتر الباشا', exact: true }).click();
    await expect(open(101)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/order-types-${role}.png`, fullPage: true });
  });
}
