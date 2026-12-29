import { test, expect, type Page } from '@playwright/test';
const paths = {
  Merchant: 'merchant',
  MerchantEmployee: 'merchant',
  SalesEmployee: 'sales-employee',
  ManagementEmployee: 'management-employee',
  DeliveryAgent: 'delivery-agent',
} as const;
type Role = keyof typeof paths;
const roleVariant = (role: Role) =>
  role === 'Merchant' || role === 'MerchantEmployee'
    ? 'merchant'
    : role === 'SalesEmployee'
      ? 'sales'
      : role === 'ManagementEmployee'
        ? 'management'
        : 'delivery';
async function setup(page: Page, role: Role, external = false) {
  const calls: string[] = [];
  const writes: { method: string; body: Record<string, unknown> }[] = [];
  const issueWrites: { path: string; body: Record<string, unknown> }[] = [];
  const state = {
    failSave: false,
    failReturn: false,
    lostReturn: false,
    syncStatus: null as string | null,
    failAreas: false,
    failStatuses: false,
    invalidDetail: false,
    order: {
      deliveryMode: null as string | null,
      orderType: 'Normal',
      oliveryOrderId: external ? 888 : null,
      userId: 7,
      assignedToEmployeeId: 7,
      assignedToDeliveryAgentId: 7,
      orderId: 21,
      customerName: 'محمد أحمد',
      customerMobile: '0991234567',
      customerArea: external ? 'حلب' : 'دمشق',
      customerAddress: 'شارع النصر 12',
      status: 'Processing',
      deliveryStatus: 'Assigned',
      createdAt: '2026-09-19T10:00:00Z',
      deliveryFee: 5,
      orderTotalUSD: 35,
      items: [
        {
          productCode: 11,
          productName: 'حقيبة أنيقة',
          quantity: 2,
          actualSellPriceUSD: 15,
          merchantSellPriceUSD: 12,
          color: 'أسود',
        },
      ],
    },
    history: [] as Record<string, unknown>[],
    issues: [] as Record<string, unknown>[],
  };
  const user = {
    userId: 7,
    role,
    accountStatus: 'Approved',
    firstName: 'أحمد',
    ...(role === 'MerchantEmployee' ? { ownerMerchantId: 7 } : {}),
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/api/')[1];
    calls.push(path);
    const reply = (data: unknown) => route.fulfill({ json: { isSuccess: true, data } });
    if (path === 'Auth/login') return reply({ user, token: 'test' });
    expect(request.headers().authorization).toBe('Bearer test');
    if (path === 'User/7') return reply(user);
    if (path === 'delivery-areas')
      return state.failAreas
        ? route.fulfill({ status: 503, json: { message: 'offline' } })
        : reply([
            { deliveryAreaId: 1, city: 'دمشق', fee: 5, isInternalDelivery: true },
            { deliveryAreaId: 2, city: 'حلب', fee: 7, isInternalDelivery: false },
          ]);
    if (path === 'orders/statuses')
      return state.failStatuses
        ? route.fulfill({ status: 403, json: { message: 'catalog forbidden' } })
        : reply(
            [
              'Pending',
              'Processing',
              'Confirmed',
              'Out for Delivery',
              'Delivered',
              'Stuck',
              'Cancelled',
              'Closed',
            ].map((status) => ({ status, isTerminal: ['Closed', 'Cancelled'].includes(status) })),
          );
    if (path === 'orders/21/history') return reply(state.history);
    if (path === 'orders/21/issues') {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        issueWrites.push({ path, body });
        state.issues.unshift({
          orderIssueId: state.issues.length + 1,
          orderId: 21,
          note: body.note,
          status: 'Open',
          canResolve: true,
          createdAt: '2026-10-09T08:00:00Z',
          createdByName: 'أحمد',
        });
      }
      return reply(state.issues);
    }
    if (/^orders\/issues\/\d+\/resolve$/.test(path)) {
      const body = request.postDataJSON();
      issueWrites.push({ path, body });
      const issueId = Number(path.split('/')[2]);
      const issue = state.issues.find((item) => Number(item.orderIssueId) === issueId);
      if (issue)
        Object.assign(issue, {
          status: 'Resolved',
          canResolve: false,
          resolutionNote: body.resolutionNote,
          resolvedAt: '2026-10-09T09:00:00Z',
          resolvedByName: 'موظف الإدارة',
        });
      return reply(issue ?? null);
    }
    if (path === 'orders/21/cancel-albasha') {
      const body = request.postDataJSON();
      writes.push({ method: 'POST', body: { cancelAlBasha: true, ...body } });
      if (state.failSave)
        return route.fulfill({ status: 400, json: { message: 'الباشا رفضت الإلغاء' } });
      state.order.status = 'Cancelled';
      return reply(state.order);
    }
    if (path === 'orders/21/delivery-status') {
      if (state.syncStatus) Object.assign(state.order, { oliveryStatus: state.syncStatus });
      return reply({ deliveryStatus: null });
    }
    if (path === 'orders/21/olivery-returns') {
      const body = request.postDataJSON();
      writes.push({ method: 'POST', body });
      if (state.failReturn)
        return route.fulfill({ status: 400, json: { message: 'Return rejected' } });
      if (state.lostReturn)
        return route.fulfill({ status: 503, json: { message: 'connection lost' } });
      Object.assign(state.order, { isReturnProcessed: true });
      for (const row of body.items) {
        const item = state.order.items.find(
          (i) => Number((i as Record<string, unknown>).orderItemId) === row.orderItemId,
        );
        if (item) Object.assign(item, { returnedQuantity: row.quantity });
      }
      return reply({ processed: true });
    }

    if (path === 'orders/21/status' || (path === 'orders/21' && request.method() === 'PUT')) {
      const body = request.postDataJSON();
      writes.push({ method: request.method(), body });
      if (state.failSave)
        return route.fulfill({ status: 403, json: { message: 'Not authorized' } });
      if (request.method() === 'PUT') Object.assign(state.order, body);
      else {
        state.history.unshift({
          fromStatus: state.order.status,
          toStatus: body.targetStatus,
          changedAt: '2026-09-19T12:00:00Z',
          changedByRole: role,
          changedById: 7,
          note: body.note,
        });
        // Olivery return close-out moves the provider state only; Order.Status stays put.
        if (external && body.targetStatus === 'completed_returned')
          Object.assign(state.order, { oliveryStatus: 'مكتمل راجع' });
        else state.order.status = body.targetStatus;
      }
      return reply(state.order);
    }
    if (path === 'orders/21')
      return reply(state.invalidDetail ? { ...state.order, items: null } : state.order);
    if (path === 'orders' || path === 'orders/my-deliveries')
      return reply({ items: [state.order], page: 1, totalPages: 1, totalCount: 1 });
    return reply([]);
  });
  await page.goto('/login');
  await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
  await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/${paths[role]}$`));
  await navigate(page, `/${paths[role]}/order?id=21`);
  await expect(page.getByText('العميل: محمد أحمد', { exact: true })).toBeVisible();
  return { state, calls, writes, issueWrites };
}
async function navigate(page: Page, path: string) {
  await page.evaluate((url) => {
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}
async function saveStatus(page: Page) {
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
}

for (const role of Object.keys(paths) as Role[]) {
  test(`${role}: order issues are visible to every role except delivery`, async ({ page }) => {
    const api = await setup(page, role);
    if (role === 'DeliveryAgent') {
      await expect(page.getByText('مشكلات الطلب', { exact: true })).toHaveCount(0);
      expect(api.calls).not.toContain('orders/21/issues');
    } else {
      await expect(page.getByText('مشكلات الطلب', { exact: true })).toBeVisible();
      await expect(
        page.getByText('لا توجد مشكلات مسجلة لهذا الطلب', { exact: true }),
      ).toBeVisible();
      expect(api.calls).toContain('orders/21/issues');

      api.state.issues.push({
        orderIssueId: 91,
        orderId: 21,
        note: 'مشكلة مفتوحة لاختبار صلاحية الحل',
        status: 'Open',
        canResolve: true,
        createdAt: '2026-10-09T08:00:00Z',
        createdByName: 'أحمد',
      });
      await page.getByRole('button', { name: 'تحديث مشكلات الطلب', exact: true }).click();
      await expect(
        page.getByText('مشكلة مفتوحة لاختبار صلاحية الحل', { exact: true }),
      ).toBeVisible();
      if (role === 'ManagementEmployee')
        await expect(page.getByRole('button', { name: 'حل المشكلة', exact: true })).toBeVisible();
      else
        await expect(page.getByRole('button', { name: 'حل المشكلة', exact: true })).toHaveCount(0);
      expect(api.issueWrites).toHaveLength(0);
    }
  });
}

test('delivered order supports issue creation and resolution like the dashboard', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  // The order's own status decides; a Completed internal order has no DeliveryStatus at all.
  api.state.order.status = 'Completed';
  Object.assign(api.state.order, { deliveryStatus: null });
  await page.getByRole('button', { name: 'تحديث حالة التوصيل', exact: true }).click();
  const create = page.getByRole('button', { name: 'تسجيل مشكلة', exact: true });
  await expect(create).toBeEnabled();
  await create.click();
  await page
    .getByRole('textbox', { name: 'وصف مشكلة الطلب', exact: true })
    .fill('العميل أبلغ عن منتج ناقص');
  await page.getByRole('button', { name: 'حفظ المشكلة', exact: true }).click();
  await expect(page.getByText('تم تسجيل المشكلة وربطها بالطلب.', { exact: true })).toBeVisible();
  await expect(page.getByText('العميل أبلغ عن منتج ناقص', { exact: true })).toBeVisible();
  expect(api.issueWrites[0]).toEqual({
    path: 'orders/21/issues',
    body: { note: 'العميل أبلغ عن منتج ناقص' },
  });

  await page.getByRole('button', { name: 'حل المشكلة', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'ملاحظة حل المشكلة', exact: true })
    .fill('تم التواصل وإرسال المنتج الناقص');
  await page.getByRole('button', { name: 'تأكيد الحل', exact: true }).click();
  await expect(page.getByText('تم حل المشكلة وحفظ ملاحظة الحل.', { exact: true })).toBeVisible();
  await expect(page.getByText('تم التواصل وإرسال المنتج الناقص', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'حل المشكلة', exact: true })).toHaveCount(0);
  expect(api.issueWrites[1]).toEqual({
    path: 'orders/issues/1/resolve',
    body: { resolutionNote: 'تم التواصل وإرسال المنتج الناقص' },
  });
});
// The base order is Processing and belongs to user 7 (userId), with no employee creator.
async function expectOwnEditButton(page: Page, role: Role) {
  const button = page.getByRole('button', { name: 'تعديل الطلب', exact: true });
  if (role === 'DeliveryAgent') return expect(button).toHaveCount(0);
  if (role === 'MerchantEmployee') {
    // No employee creator: the owner's own order, which employees may not edit.
    await expect(button).toBeDisabled();
    return expect(page.getByText(/لا يمكن تعديل طلبات صاحب الحساب/)).toBeVisible();
  }
  return expect(button).toBeEnabled();
}
for (const role of Object.keys(paths) as Role[]) {
  test(`${role}: internal status and complete editing use guarded endpoints`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const api = await setup(page, role);
    if (role !== 'ManagementEmployee') {
      await expectOwnEditButton(page, role);
      await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
      await expect(page.getByRole('radio')).toHaveCount(1);
      await page.getByRole('radio', { name: 'ملغي', exact: true }).click();
      await saveStatus(page);
      await expect.poll(() => api.writes.length).toBe(1);
      expect(api.writes[0].body).toEqual({ targetStatus: 'Cancelled' });
      return;
    }
    await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'تم التسليم', exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: 'مؤكد', exact: true }).click();
    await saveStatus(page);
    await expect(page.getByRole('button', { name: 'إغلاق تحديث الحالة', exact: true })).toHaveCount(
      0,
    );
    expect(api.writes[0]).toEqual({ method: 'POST', body: { targetStatus: 'Confirmed' } });
    await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
    await expect(page).toHaveURL(/edit-order/);
    await page.getByLabel('رقم هاتف إضافي (اختياري)', { exact: true }).fill('+20 (100) 123-4567');
    await page.getByRole('textbox', { name: 'كمية المنتج 1', exact: true }).fill('٣');
    await page.getByRole('textbox', { name: 'لون المنتج 1', exact: true }).fill('أبيض');
    await page
      .getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true })
      .fill('شارع جديد، بناء 9');
    await page.getByRole('button', { name: 'تغيير منطقة التوصيل', exact: true }).click();
    await expect(page.getByText('حلب', { exact: true })).toHaveCount(0);
    await page.getByText('دمشق', { exact: true }).last().click();
    await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
    expect(api.writes).toHaveLength(1);
    await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
    await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
    expect(api.writes[1]).toEqual({
      method: 'PUT',
      body: {
        customerName: 'محمد أحمد',
        customerMobile: '0991234567',
        customerArea: 'دمشق',
        customerAddress: 'شارع جديد، بناء 9',
        secondCustomerPhone: '+20 (100) 123-4567',
        note: '',
        items: [{ productCode: 11, quantity: 3, actualSellPriceUSD: 15, color: 'أبيض' }],
      },
    });
    await page.getByRole('button', { name: 'العودة إلى تفاصيل الطلب', exact: true }).click();
    await expect(page.getByText('اللون: أبيض', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
  test(`${role}: external permissions distinguish owner resolution, cancellation and assigned editing`, async ({
    page,
  }) => {
    const api = await setup(page, role, true);
    await expectOwnEditButton(page, role);
    api.state.order.status = 'Stuck';
    await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
    const sheet = page.getByTestId(`${roleVariant(role)}-status-sheet`);
    if (role === 'DeliveryAgent') {
      await expect(sheet.getByRole('radio')).toHaveCount(1);
      await sheet.getByRole('radio', { name: 'ملغي', exact: true }).click();
    } else {
      await sheet.getByRole('radio', { name: 'قيد المعالجة', exact: true }).click();
      await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
      await expect(sheet.getByRole('alert')).toContainText('ملاحظة حل');
      await sheet.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' }).fill('تم حل المشكلة');
    }
    await saveStatus(page);
    await expect(sheet).toHaveCount(0);
    expect(api.writes).toHaveLength(1);
  });
}

async function editAddress(page: Page, address: string) {
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await expect(page).toHaveURL(/edit-order/);
  await page.getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true }).fill(address);
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
}
test('sales edits its own internal order before confirmation', async ({ page }) => {
  const api = await setup(page, 'SalesEmployee');
  await editAddress(page, 'عنوان من المبيعات');
  expect(api.writes).toHaveLength(1);
  expect(api.writes[0].method).toBe('PUT');
  expect(api.writes[0].body.customerAddress).toBe('عنوان من المبيعات');
});
test("merchant employee edits a colleague's order but not the owner's", async ({ page }) => {
  const api = await setup(page, 'MerchantEmployee');
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeDisabled();
  await expect(
    page.getByText('لا يمكن تعديل طلبات صاحب الحساب؛ يمكنك تعديل طلبات الموظفين فقط.', {
      exact: true,
    }),
  ).toBeVisible();
  // Created by another employee (8) of the same merchant.
  Object.assign(api.state.order, { createdByMerchantEmployeeId: 8 });
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await editAddress(page, 'عنوان من موظف التاجر');
  expect(api.writes.map((write) => write.method)).toEqual(['PUT']);
});
test('merchant cannot edit a confirmed internal order and is told why', async ({ page }) => {
  const api = await setup(page, 'Merchant');
  api.state.order.status = 'Confirmed';
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeDisabled();
  await expect(page.getByText(/«قيد المعالجة» و«عالق» فقط/)).toBeVisible();
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/owner-edit-locked.png', animations: 'disabled' });
  expect(api.writes).toHaveLength(0);
});
test('an order confirmed while the owner edits is not saved', async ({ page }) => {
  const api = await setup(page, 'SalesEmployee');
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true }).fill('عنوان متأخر');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  api.state.order.status = 'Confirmed';
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByRole('alert').last()).toContainText('قيد المعالجة');
  expect(api.writes).toHaveLength(0);
});
test('sales external order: editable while Zuhal waits, locked once In_Company', async ({
  page,
}) => {
  const api = await setup(page, 'SalesEmployee', true);
  Object.assign(api.state.order, { status: 'Printed Confirmed', oliveryStatus: 'waiting' });
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeEnabled();
  Object.assign(api.state.order, { status: 'In_Company' });
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeDisabled();
  await expect(page.getByText(/In_Company/).first()).toBeVisible();
  expect(api.writes).toHaveLength(0);
});
for (const role of ['Merchant', 'MerchantEmployee', 'SalesEmployee'] as const) {
  test(`${role}: visible internal stuck order can be resolved without ownership metadata`, async ({
    page,
  }) => {
    const api = await setup(page, role);
    api.state.order.status = 'Stuck';
    Reflect.deleteProperty(api.state.order, 'userId');
    Reflect.deleteProperty(api.state.order, 'assignedToEmployeeId');

    await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
    const sheet = page.getByTestId(`${roleVariant(role)}-status-sheet`);
    await sheet.getByRole('radio', { name: 'قيد المعالجة', exact: true }).click();
    await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
    await expect(sheet.getByRole('alert')).toContainText('ملاحظة حل التعثر');
    await sheet
      .getByRole('textbox', { name: 'ملاحظات تغيير الحالة', exact: true })
      .fill('تم حل سبب التعثر');
    await saveStatus(page);

    await expect(sheet).toHaveCount(0);
    expect(api.writes).toEqual([
      { method: 'POST', body: { targetStatus: 'Processing', note: 'تم حل سبب التعثر' } },
    ]);
  });
}

test('permission rejection retains the edit draft and review; retry sends the same payload', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.failSave = true;
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('textbox', { name: 'لون المنتج 1', exact: true }).fill('أزرق');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByRole('alert').last()).toContainText('الخادم لا يسمح لحسابك');
  await page.getByRole('button', { name: 'متابعة التعديل', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'لون المنتج 1', exact: true })).toHaveValue(
    'أزرق',
  );
  api.state.failSave = false;
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
  expect(api.writes).toHaveLength(2);
  expect(api.writes[0]).toEqual(api.writes[1]);
});
test('revalidation blocks an edit if the original area became external while reviewing', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('textbox', { name: 'لون المنتج 1', exact: true }).fill('أزرق');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  api.state.order.customerArea = 'حلب';
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByRole('alert').last()).toContainText('المنطقة الأصلية والجديدة');
  expect(api.writes).toHaveLength(0);
});
test('a stale status selection cannot overwrite a new server status', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee');
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await page.getByRole('radio', { name: 'مؤكد', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  api.state.order.status = 'Stuck';
  await page.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('تغيرت حالة الطلب');
  expect(api.writes).toHaveLength(0);
});
test('unknown delivery metadata blocks actions until retry succeeds', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.failAreas = true;
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('تعذر التحقق');
  api.state.failAreas = false;
  await page.getByRole('button', { name: 'إعادة المحاولة', exact: true }).last().click();
  await page.getByRole('radio', { name: 'مؤكد', exact: true }).click();
  await saveStatus(page);
  await expect(page.getByRole('button', { name: 'إغلاق تحديث الحالة', exact: true })).toHaveCount(
    0,
  );
});
test('details, history and waybill stay readable on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const api = await setup(page, 'ManagementEmployee');
  api.state.history = [
    {
      changedAt: '2026-09-19T12:00:00Z',
      fromStatus: 'Pending',
      toStatus: 'Processing',
      changedByRole: 'Merchant',
      note: 'ملاحظة المتابعة',
    },
  ];
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/order-details-320.png', fullPage: true });
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'معاينة وطباعة البوليصة', exact: true }).click();
  const preview = await popup;
  await expect(preview.getByText('حقيبة أنيقة', { exact: true })).toBeVisible();
  await expect(preview.getByText('أسود', { exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'طباعة / حفظ PDF' })).toBeVisible();
  await expect(preview.getByText(/سعر التاجر/)).toHaveCount(0);
});
test('edit supports complete replacement of items and confirms discarding unsaved changes', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('textbox', { name: 'لون المنتج 1', exact: true }).fill('أخضر');
  await page.getByRole('button', { name: 'رجوع', exact: true }).click();
  await expect(page.getByText('مغادرة التعديل؟', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'متابعة التعديل', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'لون المنتج 1', exact: true })).toHaveValue(
    'أخضر',
  );
  await page.getByRole('button', { name: 'إضافة منتج', exact: true }).click();
  await page.getByRole('textbox', { name: 'كود المنتج 2', exact: true }).fill('11');
  await page.getByRole('textbox', { name: 'سعر بيع المنتج 2', exact: true }).fill('20');
  await page.getByRole('textbox', { name: 'لون المنتج 2', exact: true }).fill('أزرق');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('تكرار');
  await page.getByRole('textbox', { name: 'كود المنتج 2', exact: true }).fill('22');
  await page.getByRole('button', { name: 'حذف المنتج 1', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await expect(page.getByText('مراجعة تعديلات الطلب', { exact: true })).toBeVisible();
  await page.screenshot({
    path: 'test-results/edit-order-review.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
  expect(api.writes[0].body.items).toEqual([
    { productCode: 22, quantity: 1, actualSellPriceUSD: 20, color: 'أزرق' },
  ]);
});
test('confirmed external order cannot advance manually and malformed details render an error', async ({
  page,
}) => {
  const api = await setup(page, 'DeliveryAgent', true);
  api.state.order.status = 'Confirmed';
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  // Let the refresh settle first: opening the sheet mid-refresh made this test flaky.
  await expect(page.getByText(/آخر تحديث ناجح/)).toBeVisible();
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'عالق', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'مراجعة التغيير', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'إغلاق تحديث الحالة', exact: true }).click();
  api.state.invalidDetail = true;
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await expect(
    page.getByText('تعذر التحقق من تفاصيل الطلب', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
});

test('internal action sheet permits status update after reassignment', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee');
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await page.getByRole('radio', { name: 'مؤكد', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  api.state.order.assignedToEmployeeId = 99;
  await page.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true }).click();
  await expect(page.getByTestId('management-status-sheet')).toHaveCount(0);
  expect(api.writes).toHaveLength(1);
});
test('internal return stages and normal cancelled closure have distinct actions', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.order.orderType = 'Return';
  api.state.order.status = 'Confirmed';
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  // Moving the return on, or cancelling it before its goods arrive.
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByText('بدء نقل المرتجع', { exact: true })).toBeVisible();
  await expect(page.getByText('إلغاء المرتجع', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'جاري تسليم المرجع', exact: true }).click();
  await saveStatus(page);
  await expect.poll(() => api.writes.length).toBe(1);
  expect(api.writes[0].body).toEqual({ targetStatus: 'returned_in_progress' });
  await expect(page.getByRole('button', { name: 'إغلاق تحديث الحالة', exact: true })).toHaveCount(
    0,
  );
  api.state.order.orderType = 'Normal';
  api.state.order.status = 'Cancelled';
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByText('إغلاق كراجع', { exact: true })).toBeVisible();
  // Management may also reopen a cancelled order instead of closing it.
  await expect(page.getByText('إعادة فتح الطلب', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'مكتمل راجع', exact: true }).click();
  await saveStatus(page);
  await expect.poll(() => api.writes.length).toBe(2);
  expect(api.writes[1].body).toEqual({ targetStatus: 'Completed_return' });
  await expect(page.getByRole('button', { name: 'إغلاق تحديث الحالة', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeEnabled();
});
for (const status of ['Refused on Delivery', 'Ready for Dispatch', 'Completed']) {
  test(`internal ${status} order is editable even when the API omits Olivery fields`, async ({
    page,
  }) => {
    const api = await setup(page, 'ManagementEmployee');
    api.state.order.status = status;
    Reflect.deleteProperty(api.state.order, 'oliveryOrderId');
    await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
    await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
    await expect(page).toHaveURL(/edit-order/);
    await page.getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true }).fill('عنوان معدل');
    await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
    await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
    await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
    expect(api.writes).toHaveLength(1);
    expect(api.writes[0].method).toBe('PUT');
    expect(api.writes[0].body.customerAddress).toBe('عنوان معدل');
  });
}
test('refused internal order can be delivered after all, with a required reason', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.order.status = 'Refused on Delivery';
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(page.getByText('تسليم بعد الرفض', { exact: true })).toBeVisible();
  await expect(page.getByText('إلغاء الطلب المرفوض', { exact: true })).toBeVisible();
  await expect(page.getByText('إغلاق كراجع', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'تم التسليم', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('سبب تغيير حالة الطلب المرفوض');
  expect(api.writes).toHaveLength(0);
  await page.getByLabel('ملاحظات تغيير الحالة', { exact: true }).fill('العميل رجع واستلم');
  await saveStatus(page);
  await expect.poll(() => api.writes.length).toBe(1);
  expect(api.writes[0].body).toEqual({ targetStatus: 'Delivered', note: 'العميل رجع واستلم' });
});
test('internal status sheet fits a small phone and requires stuck note', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await setup(page, 'ManagementEmployee');
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await page.getByRole('radio', { name: 'عالق', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('سبب تعثر');
  await page
    .getByRole('textbox', { name: 'ملاحظات تغيير الحالة' })
    .fill('بانتظار تصحيح عنوان العميل');
  await page.screenshot({ path: 'test-results/internal-actions-320.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(page.getByRole('button', { name: 'تأكيد وحفظ الحالة', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/internal-review-320.png', animations: 'disabled' });
});

test('merchant cancels from orders list using stored internal mode despite unavailable catalogs', async ({
  page,
}) => {
  const api = await setup(page, 'Merchant');
  api.state.order.deliveryMode = 'internal';
  api.state.order.customerArea = 'منطقة داخلية باسم مختلف';
  api.state.failAreas = true;
  api.state.failStatuses = true;
  await navigate(page, '/merchant/orders');
  await page.getByRole('button', { name: 'إجراءات الطلب #21', exact: true }).click();
  await page
    .getByTestId('order-quick-actions')
    .getByRole('button', { name: 'تحديث حالة الطلب', exact: true })
    .click();
  const sheet = page.getByTestId('merchant-status-sheet');
  await expect(sheet.getByRole('radio')).toHaveCount(1);
  await sheet.getByRole('radio', { name: 'ملغي', exact: true }).click();
  await saveStatus(page);
  await expect(sheet).toHaveCount(0);
  expect(api.writes).toEqual([{ method: 'POST', body: { targetStatus: 'Cancelled' } }]);
  // Nothing is left for the merchant to do: the cancelled order moves to the archive.
  const card = page.getByRole('button', { name: 'فتح طلب #21', exact: true });
  await expect(card).toHaveCount(0);
  await page.getByRole('switch', { name: 'عرض الأرشيف: الطلبات المنتهية' }).click();
  await expect(card).toContainText('ملغي');
});

test('merchant cancels detail response with olivery envelope and no ownership fields', async ({
  page,
}) => {
  const api = await setup(page, 'Merchant');
  Reflect.deleteProperty(api.state.order, 'oliveryOrderId');
  Reflect.deleteProperty(api.state.order, 'userId');
  Reflect.deleteProperty(api.state.order, 'assignedToEmployeeId');
  Reflect.deleteProperty(api.state.order, 'assignedToDeliveryAgentId');
  Object.assign(api.state.order, { olivery: null });
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  const sheet = page.getByTestId('merchant-status-sheet');
  await expect(sheet.getByRole('radio')).toHaveCount(1);
  await sheet.getByRole('radio', { name: 'ملغي', exact: true }).click();
  await saveStatus(page);
  await expect(sheet).toHaveCount(0);
  expect(api.writes).toEqual([{ method: 'POST', body: { targetStatus: 'Cancelled' } }]);
  await expect(page.getByText('تم تحديث حالة الطلب.', { exact: true })).toBeVisible();
});

test('external management prints using local order ID and nested shipment sequence', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  api.state.order.status = 'Confirmed';
  Reflect.deleteProperty(api.state.order, 'oliveryOrderId');
  Object.assign(api.state.order, {
    olivery: { orderId: 9001, sequence: 'SHIP-333', oliveryStatus: 'waiting' },
    deliveryStatus: null,
  });
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await page.getByRole('radio', { name: 'مطبوع مؤكد', exact: true }).click();
  await saveStatus(page);
  await expect(page.getByTestId('management-status-sheet')).toHaveCount(0);
  expect(api.writes[0].body).toEqual({ targetStatus: 'Printed Confirmed' });
  expect(api.calls).toContain('orders/21/status');
  expect(api.calls).not.toContain('orders/9001/status');
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await expect(page.getByText('مرجع الشحنة: SHIP-333', { exact: true })).toBeVisible();
  await expect.poll(() => api.calls.includes('orders/21/delivery-status')).toBe(true);
});
test('external management marks a printed order In_Company, which then locks edits and actions', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  api.state.order.status = 'Printed Confirmed';
  Object.assign(api.state.order, { oliverySequence: 'SHIP-333', oliveryStatus: 'waiting' });
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByText('تسجيل الطلب في الشركة', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'في الشركة', exact: true }).click();
  await saveStatus(page);
  await expect(page.getByTestId('management-status-sheet')).toHaveCount(0);
  expect(api.writes).toEqual([{ method: 'POST', body: { targetStatus: 'In_Company' } }]);
  await expect(page.getByText('في الشركة', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeDisabled();
  await expect(page.getByText(/لا يمكن تعديل تفاصيله/)).toBeVisible();
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByTestId('management-status-sheet').getByRole('radio')).toHaveCount(0);
  await expect(page.getByText(/لا توجد خطوات بعد هذه المرحلة/)).toBeVisible();
  await page.screenshot({ path: 'test-results/external-in-company.png', animations: 'disabled' });
});
test('external management completes a branch-returned shipment without changing local status', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  api.state.order.status = 'Cancelled';
  Object.assign(api.state.order, { oliverySequence: 'SHIP-333', oliveryStatus: 'branch_returned' });
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByText('إكمال المرتجع', { exact: true })).toBeVisible();
  await expect(page.getByText(/تُعاد للمخزون/)).toBeVisible();
  await page.screenshot({
    path: 'test-results/external-return-close-out.png',
    animations: 'disabled',
  });
  await page.getByRole('radio', { name: 'تم إتمام الإرجاع', exact: true }).click();
  await saveStatus(page);
  await expect(page.getByTestId('management-status-sheet')).toHaveCount(0);
  expect(api.writes).toEqual([{ method: 'POST', body: { targetStatus: 'completed_returned' } }]);
  expect(api.state.order.status).toBe('Cancelled');
  await expect(page.getByText('تم تحديث حالة الطلب.', { exact: true })).toBeVisible();
  // The shipment is closed out; the only thing left for management is reopening the order.
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  const sheet = page.getByTestId('management-status-sheet');
  await expect(sheet.getByRole('radio')).toHaveCount(1);
  await expect(sheet.getByText('إعادة فتح الطلب', { exact: true })).toBeVisible();
});
test('external merchant never sees In_Company or the return close-out', async ({ page }) => {
  const api = await setup(page, 'Merchant', true);
  api.state.order.status = 'Cancelled';
  Object.assign(api.state.order, { oliverySequence: 'SHIP-333', oliveryStatus: 'canceled' });
  await expect(page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByTestId('merchant-status-sheet').getByRole('radio')).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
});
test('external merchant cannot cancel after printed confirmation', async ({ page }) => {
  const api = await setup(page, 'Merchant', true);
  api.state.order.status = 'Printed Confirmed';
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByTestId('merchant-status-sheet').getByRole('radio')).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
});
test('external editing permits assigned management while waiting and rejects a closed provider window', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  api.state.order.status = 'Printed Confirmed';
  Object.assign(api.state.order, { oliveryStatus: 'printing_waiting' });
  // Wait for the refetch: tapping "edit" mid-refresh made this test flaky.
  await refreshDetails(page);
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page.getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true }).fill('عنوان معدل');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  Object.assign(api.state.order, { oliveryStatus: 'picked_up' });
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByRole('alert').last()).toContainText('نافذة');
  expect(api.writes).toHaveLength(0);
});
async function prepareReturn(page: Page) {
  const api = await setup(page, 'ManagementEmployee', true);
  api.state.order.status = 'Printed Confirmed';
  Object.assign(api.state.order, {
    oliveryStatus: 'delivered_with_return',
    isReturnProcessed: false,
  });
  Object.assign(api.state.order.items[0], { orderItemId: 44, merchantProfitUSD: 6 });
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await page.getByRole('button', { name: 'معالجة المرتجع الجزئي', exact: true }).click();
  await page.getByRole('checkbox', { name: 'إرجاع البند 44', exact: true }).click();
  return api;
}
test('external partial return validates quantities, reviews once and displays returned quantities', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const api = await prepareReturn(page);
  await page.getByLabel('الكمية المرتجعة للبند 44', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('الكمية');
  await page.getByLabel('الكمية المرتجعة للبند 44', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.screenshot({
    path: 'test-results/external-return-review.png',
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByText('تم تسجيل المرتجع الخارجي', { exact: true })).toBeVisible();
  expect(api.writes).toEqual([
    { method: 'POST', body: { items: [{ orderItemId: 44, quantity: 1 }] } },
  ]);
  expect(api.state.order.status).toBe('Printed Confirmed');
  await expect(page.getByText('الكمية المرتجعة: 1', { exact: true }).last()).toBeVisible();
});
test('external partial return rechecks live eligibility and does not write after tracking changes', async ({
  page,
}) => {
  const api = await prepareReturn(page);
  api.state.syncStatus = 'picked_up';
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('تتاح المعالجة بعد التسليم');
  expect(api.writes).toHaveLength(0);
});
test('ambiguous external return blocks repeat POST until explicit negative verification', async ({
  page,
}) => {
  const api = await prepareReturn(page);
  api.state.lostReturn = true;
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'مراجعة الكميات', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'التحقق من نتيجة المرتجع', exact: true }).click();
  await expect(page.getByRole('button', { name: 'مراجعة الكميات', exact: true })).toBeEnabled();
  expect(api.writes).toHaveLength(1);
});

test('external assigned management saves valid edits and preserves provider type', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'العنوان التفصيلي *', exact: true })
    .fill('عنوان جديد في حلب');
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
  expect(api.writes[0].method).toBe('PUT');
  expect(api.writes[0].body.customerArea).toBe('حلب');
});
test('external provider rejection preserves local status and retained notes', async ({ page }) => {
  const api = await setup(page, 'Merchant', true);
  api.state.order.status = 'Confirmed';
  api.state.failSave = true;
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await page.getByRole('radio', { name: 'ملغي', exact: true }).click();
  await page.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' }).fill('طلب العميل الإلغاء');
  await saveStatus(page);
  await expect(page.getByRole('alert')).toBeVisible();
  expect(api.state.order.status).toBe('Confirmed');
  await expect(page.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' })).toHaveValue(
    'طلب العميل الإلغاء',
  );
  expect(api.writes).toHaveLength(1);
});

test('DeliveryAgent: direct edit URL cannot open the editor', async ({ page }) => {
  const api = await setup(page, 'DeliveryAgent');
  await navigate(page, `/${paths.DeliveryAgent}/edit-order?id=21`);
  await expect(page.getByRole('alert')).toHaveText('تعديل بيانات الطلب غير متاح لحسابك.');
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
});
test('return details cannot be edited even by assigned management', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.order.orderType = 'Return';
  await navigate(page, '/management-employee/edit-order?id=21');
  await expect(
    page.getByText('بيانات طلب المرتجع للعرض فقط. استخدم إجراءات المرتجع لمتابعته.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'مراجعة التعديلات', exact: true })).toBeDisabled();
  expect(api.writes).toHaveLength(0);
});

for (const external of [false, true])
  test(`management saves ${external ? 'external' : 'internal'} edit without assignment`, async ({
    page,
  }) => {
    const api = await setup(page, 'ManagementEmployee', external);
    Reflect.deleteProperty(api.state.order, 'assignedToEmployeeId');
    await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
    await page.getByRole('textbox', { name: 'لون المنتج 1', exact: true }).fill('أزرق');
    await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
    await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
    await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
    expect(api.writes).toHaveLength(1);
    expect(api.writes[0].method).toBe('PUT');
  });

test('external uncertain receipt survives reload with missing processed flag', async ({ page }) => {
  const api = await prepareReturn(page);
  api.state.lostReturn = true;
  Reflect.deleteProperty(api.state.order, 'isReturnProcessed');
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await page.goto('/login');
  await page.getByPlaceholder('أدخل بريدك الإلكتروني').fill('test@example.com');
  await page.getByPlaceholder('أدخل كلمة المرور').fill('test-password');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
  await expect(page).toHaveURL(/management-employee$/);
  await navigate(page, '/management-employee/external-return?id=21');
  await expect(
    page.getByRole('button', { name: 'التحقق من نتيجة المرتجع', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'مراجعة الكميات', exact: true })).toBeDisabled();
  expect(api.writes).toHaveLength(1);
});

test('external screen synchronizes stale tracking and ignores missing assignment', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  Reflect.deleteProperty(api.state.order, 'assignedToEmployeeId');
  Object.assign(api.state.order.items[0], { orderItemId: 44 });
  Object.assign(api.state.order, { oliveryStatus: 'delivered', isCredited: true });
  api.state.syncStatus = 'delivered_with_return';
  await page.getByRole('button', { name: 'معالجة المرتجع الجزئي', exact: true }).click();
  await page.getByRole('checkbox', { name: 'إرجاع البند 44', exact: true }).click();
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByText('تم تسجيل المرتجع الخارجي', { exact: true })).toBeVisible();
  expect(api.writes).toHaveLength(1);
});

test('external return cannot submit when live order is explicitly not credited', async ({
  page,
}) => {
  const api = await prepareReturn(page);
  Object.assign(api.state.order, { isCredited: false });
  await page.getByRole('button', { name: 'مراجعة الكميات', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد معالجة المرتجع', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('الرصيد');
  expect(api.writes).toHaveLength(0);
});

test('live tracking displays Arabic titles and verified effects without changing local status', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  Object.assign(api.state.order, {
    status: 'Printed Confirmed',
    oliveryStatus: 'تم استلام الشحنة من التاجر',
    isCredited: true,
    isRestocked: true,
    isFeeDebited: false,
  });
  await page.getByRole('button', { name: 'تحديث حالة زحل', exact: true }).click();
  await expect(page.getByText(/آخر تحديث ناجح:/)).toBeVisible();
  await expect(page.getByText('أكد الخادم إضافة أرصدة الطلب.', { exact: true })).toBeVisible();
  await expect(page.getByText('أكد الخادم إعادة المخزون.', { exact: true })).toBeVisible();
  await expect(page.getByText('أكد الخادم خصم رسوم التوصيل.', { exact: true })).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
  expect(api.state.order.status).toBe('Printed Confirmed');
  await page.getByText('متابعة الشحنة · زحل', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/olivery-tracking.png' });
});

// Refresh the details and wait for the refetched order, so the next tap never lands mid-refresh.
async function refreshDetails(page: Page) {
  const refetched = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith('/api/orders/21'),
  );
  await page.getByRole('button', { name: /^تحديث حالة (التوصيل|زحل)$/ }).click();
  await refetched;
  // The status button is disabled while the screen refreshes, on every kind of order.
  await expect(
    page.getByRole('button', { name: /^(تحديث حالة الطلب|حل الطلب المتعثر)$/ }),
  ).toBeEnabled();
}

test('management reopens a cancelled internal order with a required reason', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee');
  api.state.order.status = 'Cancelled';
  await refreshDetails(page);
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  const sheet = page.getByTestId('management-status-sheet');
  await expect(sheet.getByText('إعادة فتح الطلب', { exact: true })).toBeVisible();
  await sheet.getByRole('radio', { name: 'قيد المعالجة', exact: true }).click();
  await page.screenshot({ path: 'test-results/order-reopen.png', animations: 'disabled' });
  await sheet.getByRole('button', { name: 'مراجعة التغيير', exact: true }).click();
  await expect(sheet.getByRole('alert')).toContainText('سبب إعادة فتح الطلب');
  expect(api.writes).toHaveLength(0);
  await sheet.getByRole('textbox', { name: 'ملاحظات تغيير الحالة' }).fill('ألغي بالخطأ');
  await saveStatus(page);
  await expect(sheet).toHaveCount(0);
  expect(api.writes).toEqual([
    { method: 'POST', body: { targetStatus: 'Processing', note: 'ألغي بالخطأ' } },
  ]);
});
for (const role of ['Merchant', 'MerchantEmployee', 'SalesEmployee'] as const)
  test(`${role}: a cancelled order cannot be reopened`, async ({ page }) => {
    const api = await setup(page, role);
    api.state.order.status = 'Cancelled';
    await refreshDetails(page);
    await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
    await expect(
      page.getByTestId(`${roleVariant(role)}-status-sheet`).getByRole('radio'),
    ).toHaveCount(0);
    expect(api.writes).toHaveLength(0);
  });
test('management edits a Zuhal order at waiting_printed and saves the order note', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  Object.assign(api.state.order, {
    status: 'Printed Confirmed',
    oliverySequence: 'SEQ-777',
    oliveryStatus: 'waiting_printed',
  });
  await refreshDetails(page);
  await page.getByRole('button', { name: 'تعديل الطلب', exact: true }).click();
  await expect(page).toHaveURL(/edit-order/);
  const note = page.getByRole('textbox', { name: 'ملاحظة الطلب (اختياري)', exact: true });
  await note.fill('  يفضل التسليم بعد العصر  ');
  await note.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/edit-order-note.png', animations: 'disabled' });
  await page.getByRole('button', { name: 'مراجعة التعديلات', exact: true }).click();
  await expect(page.getByText('ملاحظة الطلب', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'تأكيد وحفظ التعديلات', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات الطلب بنجاح', { exact: true })).toBeVisible();
  expect(api.writes).toHaveLength(1);
  expect(api.writes[0].method).toBe('PUT');
  expect(api.writes[0].body.note).toBe('يفضل التسليم بعد العصر');
});
test('sales cannot edit at waiting_printed: that stage is management only', async ({ page }) => {
  const api = await setup(page, 'SalesEmployee', true);
  Object.assign(api.state.order, { status: 'Printed Confirmed', oliveryStatus: 'waiting_printed' });
  await refreshDetails(page);
  await expect(page.getByRole('button', { name: 'تعديل الطلب', exact: true })).toBeDisabled();
});
test('Zuhal shipment number and hold reason are shown with the status', async ({ page }) => {
  const api = await setup(page, 'ManagementEmployee', true);
  Object.assign(api.state.order, {
    status: 'Printed Confirmed',
    olivery: {
      orderId: 888,
      sequence: 'SEQ-777',
      oliveryStatus: 'stuck',
      rejectReason: 'العميل لا يرد',
    },
  });
  Reflect.deleteProperty(api.state.order, 'oliveryOrderId');
  await refreshDetails(page);
  await expect(page.getByText('مرجع الشحنة: SEQ-777', { exact: true })).toBeVisible();
  const hold = page.getByTestId('zuhal-stuck-21');
  await expect(hold).toContainText('الشحنة معلّقة لدى زحل: العميل لا يرد');
  await hold.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/zuhal-stuck.png', animations: 'disabled' });
});
test('Al Basha order shows its own status and reference and offers no status change', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  Reflect.deleteProperty(api.state.order, 'oliveryOrderId');
  Object.assign(api.state.order, {
    status: 'Confirmed',
    deliveryType: 'AlBasha',
    alBashaStatus: 'قيد التوصيل',
    alBashaReference: 'BSH-55',
  });
  await refreshDetails(page);
  await expect(page.getByText('متابعة الشحنة · الباشا', { exact: true })).toBeVisible();
  await expect(page.getByText('مرجع الشحنة: BSH-55', { exact: true })).toBeVisible();
  await expect(page.getByText('حالة الباشا', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تحديث حالة زحل', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'تحديث حالة الطلب', exact: true }).click();
  await expect(page.getByTestId('management-status-sheet').getByRole('radio')).toHaveCount(0);
  expect(api.writes).toHaveLength(0);
});
const alBasha = (order: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  Reflect.deleteProperty(order, 'oliveryOrderId');
  Object.assign(order, {
    status: 'Confirmed',
    deliveryType: 'AlBasha',
    alBashaStatus: 'قيد التوصيل',
    alBashaReference: 'BSH-55',
    ...extra,
  });
};
test('Al Basha order details show its products and history, and management cancels it', async ({
  page,
}) => {
  const api = await setup(page, 'ManagementEmployee', true);
  alBasha(api.state.order);
  api.state.history = [
    { fromStatus: null, toStatus: 'Processing', changedAt: '2026-09-19T10:00:00Z' },
    {
      fromStatus: 'Processing',
      toStatus: 'Confirmed',
      changedAt: '2026-09-19T11:00:00Z',
      changedByRole: 'ManagementEmployee',
    },
  ];
  await refreshDetails(page);
  await expect(page.getByText('منتجات الطلب', { exact: true })).toBeVisible();
  await expect(page.getByText('حقيبة أنيقة', { exact: true })).toBeVisible();
  await expect(page.getByText('سجل العمليات', { exact: true })).toBeVisible();
  await expect(page.getByText('قيد المعالجة ← مؤكد', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'إلغاء طلب الباشا', exact: true }).click();
  const box = page.getByTestId('albasha-cancel');
  await box.getByLabel('سبب إلغاء طلب الباشا').fill('العميل ألغى');
  await box.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/albasha-cancel.png', animations: 'disabled' });
  await box.getByRole('button', { name: 'تأكيد إلغاء الطلب', exact: true }).click();
  await expect(page.getByText('تم إرسال إلغاء الطلب إلى الباشا.', { exact: true })).toBeVisible();
  expect(api.writes).toEqual([
    { method: 'POST', body: { cancelAlBasha: true, note: 'العميل ألغى' } },
  ]);
});
test('Al Basha cancel: the reason is optional and a refusal shows the server message', async ({
  page,
}) => {
  const api = await setup(page, 'Merchant', true);
  alBasha(api.state.order);
  api.state.failSave = true;
  await refreshDetails(page);
  await page.getByRole('button', { name: 'إلغاء طلب الباشا', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد إلغاء الطلب', exact: true }).click();
  await expect(page.getByTestId('albasha-cancel').getByRole('alert')).toContainText(
    'الباشا رفضت الإلغاء',
  );
  expect(api.writes).toEqual([{ method: 'POST', body: { cancelAlBasha: true } }]);
});
test('Al Basha cancel: an employee cancels a colleague order but not the owner’s', async ({
  page,
}) => {
  const api = await setup(page, 'MerchantEmployee', true);
  alBasha(api.state.order);
  await refreshDetails(page);
  await expect(page.getByRole('button', { name: 'إلغاء طلب الباشا', exact: true })).toHaveCount(0);
  await expect(
    page.getByText('لا يمكن إلغاء طلبات صاحب الحساب؛ يمكنك إلغاء طلبات الموظفين فقط.', {
      exact: true,
    }),
  ).toBeVisible();
  alBasha(api.state.order, { createdByMerchantEmployeeId: 9 });
  await navigate(page, `/${paths.MerchantEmployee}`);
  await navigate(page, `/${paths.MerchantEmployee}/order?id=21`);
  await page.getByRole('button', { name: 'إلغاء طلب الباشا', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد إلغاء الطلب', exact: true }).click();
  await expect(page.getByText('تم إرسال إلغاء الطلب إلى الباشا.', { exact: true })).toBeVisible();
  expect(api.writes).toHaveLength(1);
});
