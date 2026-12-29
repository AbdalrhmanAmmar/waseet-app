import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import type { Order } from '@/types/models';
import type { DeliveryMode } from '@/domain/order-workflow';
import { orderCardStatus, orderMoney, orderShipment } from '@/domain/order-card';
import type { OrderTone } from '@/domain/order-status-presentation';
import { stuckAtZuhal } from './OrderStatusSummary';
import { palette as p, typography as t } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Icon>['name'];
// Solid badges, so the status reads at a glance across the list.
const BADGE: Record<OrderTone, string> = {
  warning: '#E08A3C',
  info: '#285C94',
  success: p.primary,
  danger: p.danger,
  neutral: '#596B63',
};
const money = (value: number | null) =>
  value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
const day = (value: unknown) => {
  const date = typeof value === 'string' || typeof value === 'number' ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** One copyable line: copies `value`, shows a tick for a moment. */
function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? `تم نسخ ${label}` : `نسخ ${label}`}
      hitSlop={8}
      onPress={() => {
        void Clipboard.setStringAsync(value).then(() => {
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1500);
        });
      }}
      style={({ pressed }) => [s.copy, copied && s.copied, pressed && { opacity: 0.7 }]}
    >
      <Icon
        name={copied ? 'check' : 'content-copy'}
        size={13}
        color={copied ? '#fff' : p.primary}
      />
    </Pressable>
  );
}

function Row({
  icon,
  children,
  copy,
  testID,
  tone,
  lines = 1,
}: {
  icon: IconName;
  children: React.ReactNode;
  copy?: { value: string; label: string };
  testID?: string;
  tone?: string;
  lines?: number;
}) {
  return (
    <View style={s.row}>
      <Icon name={icon} size={17} color={p.muted} />
      <Text
        testID={testID}
        numberOfLines={lines}
        style={[s.value, tone ? { color: tone } : null, { flexShrink: 1 }]}
      >
        {children}
      </Text>
      {copy && <CopyButton {...copy} />}
    </View>
  );
}

/**
 * The order list card: customer and shipment details on one side, status and money on the other
 * (a softly curved panel), and a ⋮ button for the quick actions. Tapping the card opens details.
 */
export function OrderListCard({
  order,
  mode,
  creator,
  showProfit = false,
  testPrefix = 'order-card',
  onOpen,
  onMore,
}: {
  order: Order;
  mode: DeliveryMode;
  /** "أنشأه: …" inside a merchant account; null elsewhere. */
  creator?: string | null;
  /** The merchant's profit under the money panel (merchant accounts only). */
  showProfit?: boolean;
  /** testIDs: `${prefix}-${id}` for the card, `${prefix}-note-${id}` for its note. */
  testPrefix?: string;
  onOpen: () => void;
  onMore: () => void;
}) {
  const { badge, carrier } = orderCardStatus(order, mode);
  const amounts = orderMoney(order);
  const shipment = orderShipment(order, mode);
  const phone = order.customerMobile?.trim();
  const place = [order.customerArea, order.customerAddress]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' - ');
  const date = day(order.createdAt);
  const profit =
    showProfit && typeof order.totalMerchantProfitUSD === 'number'
      ? order.totalMerchantProfitUSD
      : null;
  const cancelled = badge.tone === 'danger';
  return (
    <View style={s.card} testID={`${testPrefix}-${order.orderId}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`فتح طلب #${order.orderId}`}
        onPress={onOpen}
        style={({ pressed }) => [s.body, pressed && { opacity: 0.85 }]}
      >
        <View style={s.info}>
          {shipment && (
            <Row
              icon="package-variant-closed"
              testID={`shipment-reference-${order.orderId}`}
              copy={{ value: shipment.reference, label: `رقم شحنة ${shipment.name}` }}
            >
              {shipment.name} · {`\u200E#${shipment.reference}`}
            </Row>
          )}
          {!!phone && (
            <Row icon="cellphone" copy={{ value: phone, label: 'هاتف العميل' }}>
              {`\u200E${phone}`}
            </Row>
          )}
          <Row icon="account-outline">{order.customerName || 'اسم العميل غير متوفر'}</Row>
          {!!date && <Row icon="calendar-blank-outline">{date}</Row>}
          <Row icon="receipt-text-outline">
            {order.orderType?.toLowerCase() === 'return' ? 'مرتجع' : 'طلب'}{' '}
            {`\u200E#${order.orderId}`}
          </Row>
          <Row icon="map-marker-outline" lines={2}>
            {place || 'العنوان غير متوفر'}
          </Row>
          {!!order.note?.trim() && (
            <Row
              icon="message-text-outline"
              tone={p.muted}
              lines={2}
              testID={`${testPrefix}-note-${order.orderId}`}
            >
              {order.note.trim()}
            </Row>
          )}
          {!!creator && (
            <Row
              icon="account-group-outline"
              tone={p.primary}
              testID={`order-creator-${order.orderId}`}
            >
              أنشأه: {creator}
            </Row>
          )}
        </View>
        <View style={s.panel}>
          <View style={[s.curve, cancelled && { backgroundColor: '#FDF3F3' }]} />
          <View
            style={[s.badge, { backgroundColor: BADGE[badge.tone] }]}
            accessibilityLabel={`حالة الطلب ${badge.label}`}
          >
            <Text numberOfLines={2} style={s.badgeText}>
              {badge.label}
            </Text>
          </View>
          {carrier && (
            <Text style={s.carrier} numberOfLines={2}>
              {carrier.name}: <Text style={s.carrierValue}>{carrier.label}</Text>
            </Text>
          )}
          {amounts.returning ? (
            <Amount value={amounts.total} label="قيمة المرتجع" />
          ) : (
            <>
              <Amount value={amounts.fee} label="رسوم التوصيل" />
              <Amount value={amounts.total} label="إجمالي التحصيل" />
              <Amount value={amounts.net} label="صافي التحصيل" strong />
            </>
          )}
          {profit != null && <Text style={s.profit}>ربحك: {`\u200E${money(profit)} USD`}</Text>}
        </View>
      </Pressable>
      {stuckAtZuhal(order, mode) && (
        <View testID={`zuhal-stuck-${order.orderId}`} style={s.stuck}>
          <Icon name="alert-circle-outline" size={16} color="#86551D" />
          <Text style={s.stuckText}>
            {order.oliveryRejectReason
              ? `الشحنة معلّقة لدى زحل: ${order.oliveryRejectReason}`
              : 'الشحنة معلّقة لدى زحل. لم يُرسل سبب التعليق.'}
          </Text>
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`إجراءات الطلب #${order.orderId}`}
        hitSlop={8}
        onPress={onMore}
        style={({ pressed }) => [s.more, pressed && { opacity: 0.7 }]}
      >
        <Icon name="dots-vertical" size={22} color={p.deep} />
      </Pressable>
    </View>
  );
}

function Amount({
  value,
  label,
  strong,
}: {
  value: number | null;
  label: string;
  strong?: boolean;
}) {
  return (
    <View style={s.amount} accessible accessibilityLabel={`${label}: ${money(value)} USD`}>
      <Text style={[s.amountValue, strong && { color: p.primary }]}>
        {money(value)} <Text style={s.currency}>USD</Text>
      </Text>
      <Text style={s.amountLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: p.surface,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 14,
  },
  body: { flexDirection: 'row-reverse', minHeight: 210 },
  // Above the panel, so the curve passes behind the details instead of over them.
  info: {
    flex: 1,
    minWidth: 0,
    gap: 9,
    paddingVertical: 14,
    paddingRight: 14,
    paddingLeft: 6,
    zIndex: 1,
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 22 },
  value: { fontSize: 14, lineHeight: 21, color: p.ink, fontFamily: t.medium, textAlign: 'right' },
  copy: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: p.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  copied: { backgroundColor: p.primary, borderColor: p.primary },
  panel: {
    zIndex: 0,
    width: '40%',
    maxWidth: 160,
    alignItems: 'center',
    gap: 6,
    paddingTop: 14,
    paddingBottom: 48,
    paddingHorizontal: 6,
  },
  // The soft panel curves into the details side, like a wave behind the money.
  curve: {
    position: 'absolute',
    top: -120,
    bottom: -120,
    left: -80,
    right: -18,
    borderTopRightRadius: 220,
    borderBottomRightRadius: 220,
    backgroundColor: p.soft,
  },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, maxWidth: '100%' },
  badgeText: {
    color: '#fff',
    fontFamily: t.bold,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  carrier: { fontSize: 11, lineHeight: 17, color: p.muted, textAlign: 'center' },
  carrierValue: { fontFamily: t.bold, color: p.deep },
  amount: { alignItems: 'center' },
  amountValue: {
    fontFamily: t.bold,
    fontSize: 18,
    lineHeight: 24,
    color: p.deep,
    writingDirection: 'ltr',
  },
  currency: { fontSize: 10, color: p.muted, fontFamily: t.medium },
  amountLabel: { fontSize: 11, lineHeight: 15, color: p.muted },
  profit: { fontSize: 11, color: p.primary, fontFamily: t.medium },
  stuck: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FFF3DD',
    marginHorizontal: 12,
    marginBottom: 46,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  stuckText: { flex: 1, fontSize: 12, lineHeight: 20, color: '#86551D', textAlign: 'right' },
  more: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
