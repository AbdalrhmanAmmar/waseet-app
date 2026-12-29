import type { Order } from '@/types/models';

// Who created an order inside a merchant account. An employee-created order keeps the owner
// merchant in userId and names the employee in createdByMerchantEmployeeId/Name.
type Viewer = { role?: string | null; userId?: unknown } | null | undefined;
const present = (value: unknown) =>
  (typeof value === 'number' && value > 0) || (typeof value === 'string' && !!value.trim());
const same = (a: unknown, b: unknown) => present(a) && present(b) && String(a) === String(b);
const fold = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * all orders; the account owner's own; every employee's (not the owner's); or one employee, by id
 * when known, else by name.
 */
export type CreatorFilter =
  | { kind: 'all' }
  | { kind: 'owner' }
  | { kind: 'employees' }
  | { kind: 'employee'; id: string | null; name: string };
export const ALL_CREATORS: CreatorFilter = { kind: 'all' };
export type CreatorChoice = { id: string; name: string };

export const isMerchantAccount = (role: unknown) =>
  role === 'Merchant' || role === 'MerchantEmployee';

/** The owner's own orders carry no employee creator. */
export const createdByOwner = (order: Order) =>
  !present(order.createdByMerchantEmployeeId) && !order.createdByMerchantEmployeeName?.trim();

export function matchesCreator(order: Order, filter: CreatorFilter) {
  if (filter.kind === 'all') return true;
  if (filter.kind === 'owner') return createdByOwner(order);
  if (filter.kind === 'employees') return !createdByOwner(order);
  if (filter.id) return same(order.createdByMerchantEmployeeId, filter.id);
  const name = fold(filter.name);
  return !!name && fold(order.createdByMerchantEmployeeName ?? '').includes(name);
}

/**
 * The server filters an employee's orders (CreatedByMerchantEmployeeId or MerchantEmployeeName);
 * the same match runs on the loaded pages too, so an older server that ignores the parameter
 * still shows only matching orders. The owner's own orders, and "every employee", have no server
 * filter: they narrow the loaded pages.
 */
export function filterByCreator(orders: Order[], filter: CreatorFilter, viewer: Viewer) {
  if (filter.kind === 'all' || !isMerchantAccount(viewer?.role)) return orders;
  return orders.filter((order) => matchesCreator(order, filter));
}

export function creatorQueryParams(filter: CreatorFilter): Record<string, string> {
  if (filter.kind !== 'employee') return {};
  if (filter.id) return { CreatedByMerchantEmployeeId: filter.id };
  const name = filter.name.trim();
  return name ? { MerchantEmployeeName: name } : {};
}

/** Employees seen in the loaded orders, added to a known list (by id; later known entries win). */
export function collectCreators(known: CreatorChoice[], orders: Order[]): CreatorChoice[] {
  const byId = new Map<string, CreatorChoice>();
  for (const choice of known)
    if (choice.id && (choice.name.trim() || !byId.has(choice.id))) byId.set(choice.id, choice);
  for (const order of orders) {
    if (!present(order.createdByMerchantEmployeeId)) continue;
    const id = String(order.createdByMerchantEmployeeId);
    const name = order.createdByMerchantEmployeeName?.trim();
    const current = byId.get(id);
    if (!current || (name && current.name === `موظف #${id}`))
      byId.set(id, { id, name: name || `موظف #${id}` });
  }
  return [...byId.values()];
}

/** The picker's employee list: the viewer first as "أنا", then by name, narrowed by a search. */
export function creatorChoices(choices: CreatorChoice[], viewer: Viewer, search = '') {
  const self = viewer?.role === 'MerchantEmployee' ? String(viewer.userId ?? '') : '';
  const query = fold(search);
  return choices
    .filter((choice) => !query || fold(choice.name).includes(query))
    .sort((a, b) => (a.id === self ? -1 : b.id === self ? 1 : a.name.localeCompare(b.name, 'ar')))
    .map((choice) => ({
      ...choice,
      label: choice.id === self ? `أنا (${choice.name})` : choice.name,
    }));
}

export function creatorFilterLabel(filter: CreatorFilter, viewer: Viewer) {
  if (filter.kind === 'all') return 'كل الطلبات';
  if (filter.kind === 'owner') return viewer?.role === 'Merchant' ? 'طلباتي' : 'صاحب الحساب';
  if (filter.kind === 'employees') return 'كل الموظفين';
  if (viewer?.role === 'MerchantEmployee' && same(filter.id, viewer.userId)) return 'طلباتي';
  return filter.name;
}

/** "أنت", the employee's name, or the account owner — null when the response says nothing. */
export function orderCreatorLabel(order: Order, viewer: Viewer): string | null {
  const name = order.createdByMerchantEmployeeName?.trim();
  if (present(order.createdByMerchantEmployeeId)) {
    if (
      viewer?.role === 'MerchantEmployee' &&
      same(order.createdByMerchantEmployeeId, viewer.userId)
    )
      return 'أنت';
    return name || `موظف #${String(order.createdByMerchantEmployeeId)}`;
  }
  if (name) return name;
  if (viewer?.role === 'Merchant') return 'أنت (صاحب الحساب)';
  return viewer?.role === 'MerchantEmployee' ? 'التاجر (صاحب الحساب)' : null;
}
