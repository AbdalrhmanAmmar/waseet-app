import type { Order } from '@/types/models';

// External shipping companies. "olivery" is Zuhal (زحل); Al Basha (الباشا) manages its own
// orders, so the app only displays its status and reference and offers no status actions.
export type OrderCarrier = 'olivery' | 'albasha';
export const CARRIER_NAMES: Record<OrderCarrier, string> = { olivery: 'زحل', albasha: 'الباشا' };
const AL_BASHA = /bash|باشا/i;
type Raw = Record<string, unknown>;

const text = (value: unknown) =>
  typeof value === 'string'
    ? value.trim() || null
    : typeof value === 'number' && Number.isFinite(value) && value > 0
      ? String(value)
      : null;

/** `deliveryType` is the persisted routing field: a converted order may keep an internal area. */
export function routedDeliveryMode(value: unknown): 'internal' | 'external' | null {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'olivery' || AL_BASHA.test(normalized)) return 'external';
  return normalized === 'internal' || normalized === 'external' ? normalized : null;
}

// The Al Basha response fields are not documented, so names are matched regardless of casing
// and underscores (alBashaStatus, al_basha_reference, bashaSequence, a nested alBasha object…).
export function readAlBashaFields(order: Raw) {
  const result: { alBashaStatus: string | null; alBashaReference: string | null } = {
    alBashaStatus: null,
    alBashaReference: null,
  };
  const shipment = (entries: [string, unknown][], prefix: string) => {
    for (const [key, value] of entries) {
      const name = key
        .replace(/[_\s]/g, '')
        .toLowerCase()
        .replace(/^(al)?basha/, 'basha');
      if (!name.startsWith(prefix)) continue;
      const field = name.slice(prefix.length);
      if (field === 'status' && typeof value === 'string') result.alBashaStatus ??= text(value);
      else if (
        ['reference', 'sequence', 'barcode', 'trackingnumber', 'shipmentid', 'orderid'].includes(
          field,
        )
      ) {
        const reference = text(value);
        const own = order.orderId ?? order.id;
        if (reference && reference !== '0' && reference !== String(own))
          result.alBashaReference ??= reference;
      }
    }
  };
  for (const [key, value] of Object.entries(order)) {
    const name = key.replace(/[_\s]/g, '').toLowerCase();
    if (/^(al)?basha$/.test(name) && value && typeof value === 'object' && !Array.isArray(value)) {
      shipment(Object.entries(value), '');
      shipment(Object.entries(value), 'basha');
    }
  }
  shipment(Object.entries(order), 'basha');
  return result;
}

/** Which company carries an external order, or null when the response names none. */
export function readCarrier(
  order: Raw,
  deliveryType: string | null,
  storedMode: string | null,
  alBasha: ReturnType<typeof readAlBashaFields>,
  oliveryEvidence: boolean,
): OrderCarrier | null {
  const type = (routedDeliveryMode(deliveryType) ? deliveryType : storedMode)?.toLowerCase() ?? '';
  if (AL_BASHA.test(type)) return 'albasha';
  if (type === 'olivery' || oliveryEvidence) return 'olivery';
  return alBasha.alBashaReference || alBasha.alBashaStatus ? 'albasha' : null;
}

// The server nests Zuhal's hold reason at an undocumented level, so it is searched for.
export function readRejectReason(source: unknown): string | null {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const entries = Object.entries(source);
  const own = entries.find(
    ([key, value]) =>
      /^(olivery_?)?reject_?reason$/i.test(key) && typeof value === 'string' && value.trim(),
  );
  if (own) return (own[1] as string).trim();
  for (const [, value] of entries) {
    const nested = readRejectReason(value);
    if (nested) return nested;
  }
  return null;
}

export const isAlBashaOrder = (order: Pick<Order, 'deliveryCarrier'>) =>
  order.deliveryCarrier === 'albasha';

/** The shipment number shown beside the status: Zuhal's sequence or Al Basha's reference. */
export function carrierReference(
  order: Order,
): { carrier: OrderCarrier; name: string; reference: string } | null {
  const carrier: OrderCarrier = isAlBashaOrder(order) ? 'albasha' : 'olivery';
  const reference = text(carrier === 'albasha' ? order.alBashaReference : order.oliverySequence);
  return reference && reference !== '0'
    ? { carrier, name: CARRIER_NAMES[carrier], reference }
    : null;
}
