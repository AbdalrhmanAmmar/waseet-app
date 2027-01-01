// In-app notifications, as served by GET notifications:
// { items: [{ notificationId, type, title, message, entityType, entityId, isRead, createdAt }],
//   totalCount, page, pageSize, totalPages }
// Field names are read case-insensitively because the responses are not documented.

export type NotificationTone = 'danger' | 'warning' | 'info' | 'return' | 'success' | 'primary';
export interface AppNotification {
  id: number;
  type: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: number | null;
  isRead: boolean;
  createdAt: string;
}
export interface NotificationPage {
  items: AppNotification[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
export type NotificationKind = 'olivery' | 'order' | 'withdrawal' | 'user' | 'issue' | 'general';

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const pick = (row: Row, ...names: string[]) => {
  for (const name of names) {
    const key = Object.keys(row).find(
      (candidate) => candidate.toLowerCase() === name.toLowerCase(),
    );
    if (key !== undefined && row[key] !== undefined && row[key] !== null) return row[key];
  }
  return undefined;
};
const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
const positiveId = (value: unknown) => {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  return Number.isSafeInteger(number) && number > 0 && number <= 2147483647 ? number : null;
};
const count = (value: unknown, fallback = 0) => {
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
};
/** Accepts the bare payload or the usual `{ isSuccess, data }` envelope. */
const unwrap = (body: unknown): unknown =>
  isRow(body) && 'data' in body && ('isSuccess' in body || 'success' in body || !('items' in body))
    ? body.data
    : body;

export function normalizeNotification(raw: unknown): AppNotification | null {
  if (!isRow(raw)) return null;
  const id = positiveId(pick(raw, 'notificationId', 'id'));
  if (id == null) return null;
  const createdAt = text(pick(raw, 'createdAt', 'created_at'));
  return {
    id,
    type: text(pick(raw, 'type', 'notificationType')) || 'General',
    title: text(pick(raw, 'title')) || 'إشعار',
    message: text(pick(raw, 'message', 'body')),
    entityType: text(pick(raw, 'entityType', 'entity_type')) || null,
    entityId: positiveId(pick(raw, 'entityId', 'entity_id')),
    isRead: pick(raw, 'isRead', 'is_read') === true,
    createdAt: Number.isFinite(Date.parse(createdAt)) ? createdAt : '',
  };
}

export function readNotificationPage(
  body: unknown,
  requestedPage = 1,
  requestedSize = 20,
): NotificationPage {
  const data = unwrap(body);
  const container = isRow(data) ? data : {};
  const list = Array.isArray(data) ? data : pick(container, 'items', 'notifications', 'results');
  const seen = new Set<number>();
  const items = (Array.isArray(list) ? list : [])
    .map(normalizeNotification)
    .filter((item): item is AppNotification => {
      if (!item || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  const pageSize = count(pick(container, 'pageSize'), requestedSize) || requestedSize;
  const totalCount = count(pick(container, 'totalCount', 'total'), items.length);
  return {
    items,
    totalCount,
    page: count(pick(container, 'page', 'pageNumber'), requestedPage) || requestedPage,
    pageSize,
    totalPages: count(pick(container, 'totalPages'), Math.max(1, Math.ceil(totalCount / pageSize))),
  };
}

export function readUnreadCount(body: unknown): number {
  const data = unwrap(body);
  if (typeof data === 'number' || typeof data === 'string') return count(data);
  if (isRow(data)) return count(pick(data, 'unreadCount', 'count', 'total', 'value'));
  return 0;
}

const STATUS_TONES: [RegExp, NotificationTone][] = [
  [/ملغ[ىي]|[إاأ]لغاء|[أا]لغي|رفض|مرفوض|فشل/, 'danger'],
  [/عالق|متأخر|مشكلة|لا رد|لم يتم الرد/, 'warning'],
  [/إرجاع|ارجاع|مرتجع|راجع/, 'return'],
  [/جدولة|مؤجل|تأجيل/, 'info'],
  [/تم التسليم|تم التوصيل|سُلّم|مكتمل|تم الدفع|موافقة|تمت الموافقة/, 'success'],
];
const toneFor = (value: string): NotificationTone =>
  STATUS_TONES.find(([pattern]) => pattern.test(value))?.[1] ?? 'primary';

export function notificationKind(item: Pick<AppNotification, 'type' | 'entityType'>) {
  const type = item.type.toLowerCase(),
    entity = (item.entityType ?? '').toLowerCase();
  if (type.includes('olivery')) return 'olivery' satisfies NotificationKind;
  if (type.includes('withdraw') || entity.includes('withdraw'))
    return 'withdrawal' satisfies NotificationKind;
  if (type.includes('issue') || entity.includes('issue')) return 'issue' satisfies NotificationKind;
  if (entity === 'user' || type.includes('user') || type.includes('merchant'))
    return 'user' satisfies NotificationKind;
  if (entity === 'order' || type.includes('order')) return 'order' satisfies NotificationKind;
  return 'general' satisfies NotificationKind;
}

/** How a notification reads in the list: a short subject, a tone, and one line of detail. */
export function presentNotification(item: AppNotification) {
  const quoted = item.message.match(/«([^»]+)»/)?.[1]?.trim() || null;
  const titled = item.title.match(/^(.*?#\s*\d+)\s*[:：]\s*(.+)$/);
  const reason = item.message.match(/(?:—|-)\s*السبب\s*[:：]\s*(.+)$/)?.[1]?.trim() || null;
  const status = quoted ?? titled?.[2]?.trim() ?? null;
  const kind: NotificationKind = notificationKind(item);
  return {
    subject: titled?.[1]?.trim() || item.title,
    status,
    detail: reason
      ? `السبب: ${reason}`
      : kind === 'olivery' && status
        ? 'تحديث من شركة التوصيل زحل'
        : item.message || item.title,
    tone: toneFor(status ?? `${item.title} ${item.message}`),
    kind,
  };
}

/**
 * The order a notification is about, if any. Order, Zuhal and issue notifications carry the
 * order in entityId; push payloads may name it orderId instead.
 */
export function notificationOrderId(source: {
  entityType?: unknown;
  entityId?: unknown;
  orderId?: unknown;
  type?: unknown;
}): number | null {
  const direct = positiveId(source.orderId);
  if (direct != null) return direct;
  const entity = text(source.entityType).toLowerCase();
  const type = text(source.type).toLowerCase();
  if (entity === 'order' || (!entity && (type.includes('order') || type.includes('olivery'))))
    return positiveId(source.entityId);
  return null;
}

export function notificationTime(createdAt: string, now = new Date()): string {
  const date = new Date(createdAt);
  if (!createdAt || !Number.isFinite(date.getTime())) return '';
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `منذ ${minutes} د`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} س`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `منذ ${days} ي`;
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
}

/**
 * Custom fields of a tapped push, wherever the platform put them: expo-notifications exposes
 * them as `content.data`, and on iOS the raw APNs payload (where FCM puts custom keys at the
 * top level) sits on the trigger.
 */
export function pushPayload(response: {
  notification?: { request?: { content?: { data?: unknown }; trigger?: unknown } };
}): Record<string, unknown> {
  const request = response.notification?.request;
  // iPhone puts the push's custom keys in trigger.payload; Android (FCM) in trigger.remoteMessage.data.
  const trigger = request?.trigger as
    { payload?: unknown; remoteMessage?: { data?: unknown } | null } | null | undefined;
  const object = (value: unknown): Record<string, unknown> => (isRow(value) ? value : {});
  return {
    ...object(trigger?.payload),
    ...object(trigger?.remoteMessage?.data),
    ...object(request?.content?.data),
  };
}
