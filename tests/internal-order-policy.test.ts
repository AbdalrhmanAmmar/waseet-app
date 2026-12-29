import test from 'node:test';
import assert from 'node:assert/strict';
import {
  internalTargets,
  internalTerminal,
  internalClosedFor,
  canEditInternal,
  internalRequiresNote,
  internalActionFor,
  returnCancelled,
  CANCEL_RETURN_COPY,
} from '../src/domain/internal-order-policy';
import { orderDetails } from '../src/api/normalizers';
import { resolveDeliveryMode } from '../src/domain/order-delivery-list';
import { guardedStatusChange, uncertainStatuses } from '../src/api/shared/order-guards';
const order = orderDetails(
  {
    orderId: 21,
    status: 'Processing',
    orderType: 'Normal',
    oliveryOrderId: null,
    userId: 7,
    assignedToEmployeeId: 7,
    assignedToDeliveryAgentId: 7,
    customerArea: 'دمشق',
    items: [],
  },
  21,
);
const roles = ['Merchant', 'SalesEmployee', 'DeliveryAgent', 'ManagementEmployee'];
const management = { role: 'ManagementEmployee', userId: 1 };
const matrix: [string, string, string[]][] = [
  ['Processing', 'Confirmed', ['ManagementEmployee']],
  ['Confirmed', 'Ready for Dispatch', ['ManagementEmployee']],
  ['Processing', 'Stuck', ['ManagementEmployee']],
  ['Stuck', 'Processing', ['Merchant', 'SalesEmployee', 'ManagementEmployee']],
  ['Confirmed', 'Out for Delivery', ['ManagementEmployee']],
  ['Ready for Dispatch', 'Out for Delivery', ['ManagementEmployee']],
  ['Postponed', 'Out for Delivery', ['ManagementEmployee']],
  ...['Delivered', 'Refused on Delivery', 'Postponed', 'Stuck'].map(
    (to) =>
      ['Out for Delivery', to, ['DeliveryAgent', 'ManagementEmployee']] as [
        string,
        string,
        string[],
      ],
  ),
  ...[
    'Processing',
    'Confirmed',
    'Ready for Dispatch',
    'Stuck',
    'Out for Delivery',
    'Postponed',
  ].map((from) => [from, 'Cancelled', roles] as [string, string, string[]]),
  ['Cancelled', 'Completed_return', ['ManagementEmployee']],
  ['Refused on Delivery', 'Completed_return', ['ManagementEmployee']],
  ['Delivered', 'Completed', ['ManagementEmployee']],
];
test('all internal normal transition permissions match the four-role matrix', () => {
  for (const [from, to, allowed] of matrix)
    for (const role of roles) {
      assert.equal(
        internalTargets({ ...order, status: from }, { role, userId: 7 }, 'internal').includes(to),
        allowed.includes(role),
        `${role}: ${from} -> ${to}`,
      );
      assert.equal(
        internalTargets({ ...order, status: from }, { role, userId: 99 }, 'internal').includes(to),
        allowed.includes(role),
        `unassigned/non-owner ${role}: ${from} -> ${to}`,
      );
    }
  for (const role of roles)
    for (const status of [
      'Completed',
      'Completed_return',
      'completed_returned',
      'Closed',
      'Unknown',
    ])
      assert.deepEqual(internalTargets({ ...order, status }, { role, userId: 7 }, 'internal'), []);
});
test('return lifecycle: no normal delivery; only management cancels, at any stage', () => {
  const states = {
    Processing: ['Confirmed'],
    Confirmed: ['returned_in_progress'],
    returned_in_progress: ['returned_delivered'],
    returned_delivered: ['completed_returned'],
    completed_returned: [],
    Cancelled: [],
  };
  const cancellable = [
    'Processing',
    'Confirmed',
    'returned_in_progress',
    'returned_delivered',
    'completed_returned',
  ];
  for (const [status, forward] of Object.entries(states))
    for (const role of roles) {
      const returning = { ...order, orderType: 'Return', status };
      const expected =
        role === 'ManagementEmployee'
          ? [...forward, ...(cancellable.includes(status) ? ['Cancelled'] : [])]
          : role === 'DeliveryAgent' && ['Confirmed', 'returned_in_progress'].includes(status)
            ? forward
            : [];
      assert.deepEqual(internalTargets(returning, { role, userId: 7 }, 'internal'), expected);
      assert.deepEqual(internalTargets(returning, { role, userId: 99 }, 'internal'), expected);
      // A finalized return can only be cancelled, and only by management.
      assert.deepEqual(
        internalTargets({ ...returning, isReturnFinalized: true }, { role, userId: 7 }, 'internal'),
        role === 'ManagementEmployee' && cancellable.includes(status) ? ['Cancelled'] : [],
      );
    }
});
test('stuck resolution follows the visible-order role without requiring ownership metadata', () => {
  const stuck = { ...order, status: 'Stuck' };
  for (const role of ['Merchant', 'MerchantEmployee', 'SalesEmployee'])
    assert.deepEqual(
      internalTargets(
        { ...stuck, userId: undefined },
        { role, userId: undefined, ownerMerchantId: undefined },
        'internal',
      ),
      ['Processing', 'Cancelled'],
    );
  assert.deepEqual(
    internalTargets(
      stuck,
      { role: 'MerchantEmployee', userId: 99, ownerMerchantId: 7 },
      'internal',
    ),
    ['Processing', 'Cancelled'],
  );
  assert.deepEqual(internalTargets(stuck, { role: 'MerchantEmployee', userId: 7 }, 'internal'), [
    'Processing',
    'Cancelled',
  ]);
  for (const patch of [{ orderType: undefined }])
    assert.deepEqual(
      internalTargets(
        { ...order, ...patch },
        { role: 'ManagementEmployee', userId: 7 },
        'internal',
      ),
      [],
    );
  assert.deepEqual(
    internalTargets(order, { role: 'ManagementEmployee', userId: 7 }, 'external'),
    [],
  );
  assert.deepEqual(
    internalTargets(
      order,
      { role: 'ManagementEmployee', userId: 7, accountStatus: 'Suspended' },
      'internal',
    ),
    [],
  );
  assert.deepEqual(internalTargets(order, null, 'internal'), []);
});
test('delivery can update an internal order when the API omits Olivery fields', () => {
  const current = orderDetails(
    {
      orderId: 395656,
      status: 'Out for Delivery',
      orderType: 'Normal',
      customerArea: 'دمشق',
      items: [],
    },
    395656,
  );
  const areas = [{ deliveryAreaId: 1, city: 'دمشق', fee: 3, isInternalDelivery: true }];
  const mode = resolveDeliveryMode(current, areas);
  assert.equal(mode, 'internal');
  assert.deepEqual(
    internalTargets(
      current,
      {
        role: 'DeliveryAgent',
        userId: 7,
        accountStatus: 'Approved',
      },
      mode,
    ),
    ['Delivered', 'Refused on Delivery', 'Postponed', 'Stuck', 'Cancelled'],
  );
  const external = { ...current, oliveryOrderId: 22 };
  assert.deepEqual(
    internalTargets(
      external,
      { role: 'DeliveryAgent', userId: 7 },
      resolveDeliveryMode(external, areas),
    ),
    [],
  );
});
test('assigned management may edit closed internal orders; cancellation is not terminal', () => {
  for (const role of roles)
    for (const status of ['Processing', 'Completed', 'Cancelled', 'Closed'])
      assert.equal(
        canEditInternal({ ...order, status }, { role, userId: 7 }, 'internal'),
        role === 'ManagementEmployee',
      );
  assert.equal(
    canEditInternal(order, { role: 'ManagementEmployee', userId: 99 }, 'internal'),
    true,
  );
  assert.equal(internalTerminal('Cancelled'), false);
  assert.equal(internalTerminal('completed_returned'), true);
  assert.equal(internalRequiresNote('Stuck', 'Cancelled'), false);
  assert.equal(internalRequiresNote('Stuck', 'Processing'), true);
  assert.equal(internalRequiresNote('Out for Delivery', 'Stuck'), true);
});
test('PascalCase backend identity fields preserve explicit null routing', () => {
  const parsed = orderDetails(
    {
      ...order,
      oliveryOrderId: undefined,
      assignedToEmployeeId: undefined,
      userId: undefined,
      OliveryOrderId: null,
      AssignedToEmployeeId: 7,
      UserId: 7,
    },
    21,
  );
  assert.deepEqual(internalTargets(parsed, { role: 'ManagementEmployee', userId: 7 }, 'internal'), [
    'Confirmed',
    'Stuck',
    'Cancelled',
  ]);
});
test('guard ignores reassignment, verifies post-write details and handles a lost response', async () => {
  for (const scenario of ['reassigned', 'lost-response', 'unconfirmed', 'success']) {
    uncertainStatuses.clear();
    let current = { ...order, assignedToEmployeeId: scenario === 'reassigned' ? 99 : 7 };
    let writes = 0,
      reads = 0;
    const result = await guardedStatusChange(
      { orderId: 21, status: 'Confirmed', expectedStatus: 'Processing' },
      async (args) => {
        if (args.url === 'delivery-areas')
          return { data: [{ city: 'دمشق', deliveryAreaId: 1, isInternalDelivery: true, fee: 5 }] };
        if (args.url === 'orders/statuses')
          return { data: [{ status: 'Processing', isTerminal: false }] };
        if (args.method === 'POST') {
          writes++;
          if (scenario !== 'unconfirmed') current = { ...current, status: 'Confirmed' };
          return scenario === 'lost-response'
            ? { error: { status: 503, message: 'connection lost' } }
            : { data: { status: 'raw entity' } };
        }
        reads++;
        return { data: current };
      },
      { role: 'ManagementEmployee', userId: 7 },
    );
    assert.equal(writes, 1);
    assert.equal(!!result.error, scenario === 'unconfirmed');
    assert.equal(reads, 2);
  }
});

test('merchant cancellation uses explicit server delivery mode when auxiliary catalogs are denied', async () => {
  let current = { ...order, deliveryMode: 'internal', customerArea: 'اسم منطقة جديد' };
  let posts = 0;
  const result = await guardedStatusChange(
    { orderId: 21, status: 'Cancelled', expectedStatus: 'Processing' },
    async (args) => {
      if (args.url === 'delivery-areas' || args.url === 'orders/statuses')
        return { error: { status: 403, message: 'forbidden' } };
      if (args.method === 'POST') {
        posts++;
        current = { ...current, status: 'Cancelled' };
      }
      return { data: current };
    },
    { role: 'Merchant', userId: 7 },
  );
  assert.equal(result.error, undefined);
  assert.equal(posts, 1);
});

test('merchant detail contract with olivery null permits cancellation without ownership or assignment fields', () => {
  const raw = {
    orderId: 657173,
    customerName: 'Test',
    customerArea: 'دمشق',
    status: 'Processing',
    orderType: 'Normal',
    olivery: null,
    items: [],
  };
  const detail = orderDetails({ isSuccess: true, data: raw }, 657173);
  assert.equal(detail.oliveryOrderId, null);
  assert.deepEqual(internalTargets(detail, { role: 'Merchant', userId: 7 }, 'internal'), [
    'Cancelled',
  ]);
  assert.deepEqual(
    internalTargets({ ...detail, status: 'Stuck' }, { role: 'Merchant', userId: 7 }, 'internal'),
    ['Processing', 'Cancelled'],
  );
  assert.equal(canEditInternal(detail, { role: 'Merchant', userId: 7 }, 'internal'), false);
  for (const patch of [
    { olivery: undefined },
    { olivery: {} },
    { oliveryOrderId: 55 },
    { OliveryOrderId: 55 },
  ]) {
    const current = orderDetails({ ...raw, ...patch }, 657173);
    const mode = resolveDeliveryMode(current, [
      { deliveryAreaId: 1, city: 'دمشق', fee: 3, isInternalDelivery: true },
    ]);
    assert.deepEqual(
      internalTargets(current, { role: 'Merchant', userId: 7 }, mode),
      mode === 'internal' ? ['Cancelled'] : [],
    );
  }
});

test('delivery status actions ignore absent, null and different assignment but preserve lifecycle rules', () => {
  for (const assignedToDeliveryAgentId of [undefined, null, 99]) {
    const current = { ...order, assignedToDeliveryAgentId };
    const actor = { role: 'DeliveryAgent', userId: 7 };
    assert.deepEqual(
      internalTargets({ ...current, status: 'Out for Delivery' }, actor, 'internal'),
      ['Delivered', 'Refused on Delivery', 'Postponed', 'Stuck', 'Cancelled'],
    );
    assert.deepEqual(
      internalTargets({ ...current, orderType: 'Return', status: 'Confirmed' }, actor, 'internal'),
      ['returned_in_progress'],
    );
    assert.deepEqual(
      internalTargets(
        { ...current, orderType: 'Return', status: 'returned_in_progress' },
        actor,
        'internal',
      ),
      ['returned_delivered'],
    );
    assert.deepEqual(
      internalTargets({ ...current, orderType: 'Return', status: 'Processing' }, actor, 'internal'),
      [],
    );
    assert.deepEqual(
      internalTargets(
        { ...current, orderType: 'Return', status: 'returned_delivered' },
        actor,
        'internal',
      ),
      [],
    );
  }
});

test('a cancelled return is final, needs no reason and says nothing is restocked', async () => {
  const cancelledReturn = { ...order, orderType: 'Return', status: 'Cancelled' };
  assert.equal(returnCancelled(cancelledReturn), true);
  assert.equal(returnCancelled({ ...order, status: 'Cancelled' }), false);
  // A cancelled normal order can still be reopened; a cancelled return cannot.
  assert.equal(internalTerminal('Cancelled', 'Return'), true);
  assert.equal(internalTerminal('Cancelled', 'Normal'), false);
  assert.deepEqual(internalTargets({ ...order, status: 'Cancelled' }, management, 'internal'), [
    'Processing',
    'Completed_return',
  ]);
  assert.deepEqual(internalTargets(cancelledReturn, management, 'internal'), []);
  assert.equal(internalActionFor('Confirmed', 'Cancelled', 'Return'), CANCEL_RETURN_COPY);
  assert.match(CANCEL_RETURN_COPY.effect, /لا يتغير المخزون ولا الأرصدة/);
  assert.equal(internalActionFor('Confirmed', 'Cancelled', 'Normal')?.label, 'إلغاء الطلب');
  assert.equal(internalRequiresNote('returned_in_progress', 'Cancelled'), false);
  // After the goods arrive, and even once completed, the copy says what was or was not settled.
  assert.match(
    internalActionFor('returned_delivered', 'Cancelled', 'Return')!.effect,
    /التسوية لم تتم/,
  );
  assert.equal(
    internalActionFor('completed_returned', 'Cancelled', 'Return')?.label,
    'إلغاء المرتجع المكتمل',
  );
  // A completed return stays open to management (to cancel it) and closed to everyone else.
  const completedReturn = { ...order, orderType: 'Return', status: 'completed_returned' };
  assert.equal(internalClosedFor(completedReturn, management, 'internal'), false);
  assert.equal(
    internalClosedFor(completedReturn, { role: 'DeliveryAgent', userId: 7 }, 'internal'),
    true,
  );
  assert.equal(internalClosedFor(cancelledReturn, management, 'internal'), true);

  // The guarded change re-reads the return and posts the cancellation (note optional).
  for (const [status, allowed] of [
    ['returned_in_progress', true],
    ['returned_delivered', true],
    ['completed_returned', true],
  ] as const) {
    let current: Record<string, unknown> = {
      ...order,
      orderType: 'Return',
      originalOrderId: 20,
      status,
    };
    const posts: unknown[] = [];
    const result = await guardedStatusChange(
      { orderId: 21, status: 'Cancelled', expectedStatus: status },
      async (args) => {
        if (args.url === 'delivery-areas')
          return { data: [{ city: 'دمشق', deliveryAreaId: 1, isInternalDelivery: true, fee: 5 }] };
        if (args.url === 'orders/statuses') return { data: [] };
        if (args.method === 'POST') {
          posts.push(args.data);
          current = { ...current, status: 'Cancelled' };
        }
        return { data: current };
      },
      management,
    );
    assert.equal(!result.error, allowed, status);
    assert.equal(posts.length, allowed ? 1 : 0, status);
    if (allowed) assert.equal((posts[0] as { targetStatus: string }).targetStatus, 'Cancelled');
  }
});
