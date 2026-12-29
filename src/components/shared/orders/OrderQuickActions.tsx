import { useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import { useSession } from '@/hooks/shared/use-session';
import { useReducedMotion } from '@/hooks/shared/use-reduced-motion';
import { useOrderQuery } from '@/api/shared/orders';
import { can } from '@/auth/permissions';
import { actorFromUser, internalClosedFor } from '@/domain/internal-order-policy';
import { externalClosedFor } from '@/domain/external-order-policy';
import { orderEditDecision } from '@/domain/order-edit-policy';
import { isAlBashaOrder } from '@/domain/order-carrier';
import { orderCopyText, orderCardStatus } from '@/domain/order-card';
import { customerWhatsAppUrl } from '@/domain/order-phone';
import { orderMap, orderPhone } from '@/domain/order-workspace';
import type { DeliveryMode } from '@/domain/order-workflow';
import type { Order } from '@/types/models';
import { AlBashaCancel } from './AlBashaCancel';
import { useWaybill } from './OrderWaybill';
import { palette as p, typography as t } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Icon>['name'];
type Action = {
  key: string;
  label: string;
  icon: IconName;
  onPress?: () => void;
  /** Why the action is unavailable now; shown under it. */
  reason?: string | null;
  busy?: boolean;
};

/**
 * The ⋮ menu of an order card: the same actions as the details screen, with the same rules.
 * It re-reads the order, so edit and status rules use the latest server copy.
 */
export function OrderQuickActions({
  order: listed,
  mode,
  onClose,
  onOpen,
  onEdit,
  onUpdateStatus,
  archived = false,
}: {
  order: Order;
  mode: DeliveryMode;
  /** The list already knows the order is finished for this viewer (it sits in the archive). */
  archived?: boolean;
  onClose: () => void;
  onOpen: () => void;
  onEdit: () => void;
  /** Opens the status sheet; omitted where the screen has none. */
  onUpdateStatus?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { role, userData } = useSession();
  const query = useOrderQuery(listed.orderId, { refetchOnMountOrArgChange: true });
  const fresh = query.currentData && String(query.currentData.orderId) === String(listed.orderId);
  const order = fresh ? query.currentData! : listed;
  const checking = query.isFetching && !fresh;
  const actor = actorFromUser(userData);
  const waybill = useWaybill(order);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const link = (url: string | null, kind: string) => async () => {
    if (!url) return;
    setError('');
    try {
      await Linking.openURL(url);
    } catch {
      setError(`تعذر فتح ${kind}. حاول مرة أخرى.`);
    }
  };
  const phone = orderPhone(order.customerMobile);
  const whatsapp = customerWhatsAppUrl(order.customerMobile);
  const map = orderMap(order);
  const edit = orderEditDecision(order, actor, mode);
  const closed =
    archived ||
    (mode === 'internal'
      ? internalClosedFor(order, actor, mode)
      : mode === 'external'
        ? externalClosedFor(order, actor)
        : false);
  const statusReason =
    mode === 'external' && isAlBashaOrder(order)
      ? 'شركة الباشا تدير حالة هذه الشحنة.'
      : closed
        ? 'هذا الطلب في حالة نهائية.'
        : null; // An unknown delivery type is the status sheet's to explain, as before.
  const actions: Action[] = [
    { key: 'open', label: 'فتح التفاصيل', icon: 'open-in-new', onPress: onOpen },
    ...(can(role, 'orders.edit')
      ? [
          {
            key: 'edit',
            label: 'تعديل الطلب',
            icon: 'file-document-edit-outline' as const,
            onPress: onEdit,
            reason: checking
              ? 'جارٍ التحقق من أحدث بيانات الطلب.'
              : edit.allowed
                ? null
                : edit.reason,
          },
        ]
      : []),
    ...(can(role, 'orders.status') && onUpdateStatus
      ? [
          {
            key: 'status',
            label: 'تحديث حالة الطلب',
            icon: 'swap-horizontal' as const,
            onPress: onUpdateStatus,
            reason: statusReason,
          },
        ]
      : []),
    {
      key: 'call',
      label: 'اتصال بالعميل',
      icon: 'phone-outline',
      onPress: link(phone, 'الاتصال'),
      reason: phone ? null : 'رقم الهاتف غير متوفر.',
    },
    {
      key: 'whatsapp',
      label: 'واتساب العميل',
      icon: 'whatsapp',
      onPress: link(whatsapp, 'واتساب'),
      reason: whatsapp ? null : 'الرقم غير صالح لواتساب.',
    },
    {
      key: 'map',
      label: 'العنوان على الخريطة',
      icon: 'map-marker-outline',
      onPress: link(map, 'الخريطة'),
      reason: map ? null : 'العنوان غير متوفر.',
    },
    {
      key: 'copy',
      label: 'نسخ بيانات الطلب',
      icon: 'content-copy',
      onPress: () => {
        setError('');
        void Clipboard.setStringAsync(orderCopyText(order, mode)).then(() =>
          setNotice('تم نسخ بيانات الطلب.'),
        );
      },
    },
    {
      key: 'waybill',
      label: 'البوليصة',
      icon: 'printer-outline',
      busy: waybill.busy,
      onPress: () => void waybill.open(false),
      reason: checking ? 'جارٍ تحميل بيانات الطلب.' : null,
    },
    ...(Platform.OS !== 'web'
      ? [
          {
            key: 'share',
            label: 'مشاركة البوليصة PDF',
            icon: 'share-variant-outline' as const,
            busy: waybill.busy,
            onPress: () => void waybill.open(true),
            reason: checking ? 'جارٍ تحميل بيانات الطلب.' : null,
          },
        ]
      : []),
  ];
  const { badge } = orderCardStatus(order, mode);
  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View
          accessibilityViewIsModal
          testID="order-quick-actions"
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={s.grab} />
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={s.title}>
                طلب {`\u200E#${order.orderId}`}
                {order.customerName ? ` · ${order.customerName}` : ''}
              </Text>
              <Text style={s.sub}>{badge.label}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق إجراءات الطلب"
              onPress={onClose}
              style={s.round}
            >
              <Icon name="close" size={22} color={p.deep} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 2 }}>
            {actions.map((action) => {
              const off = !!action.reason || action.busy;
              return (
                <Pressable
                  key={action.key}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  accessibilityState={{ disabled: !!off, busy: !!action.busy }}
                  disabled={!!off}
                  onPress={action.onPress}
                  style={({ pressed }) => [s.item, pressed && { backgroundColor: p.soft }]}
                >
                  <Icon name={action.icon} size={22} color={off ? '#A7B4AD' : p.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.label, off && { color: '#8A9A92' }]}>{action.label}</Text>
                    {!!action.reason && <Text style={s.reason}>{action.reason}</Text>}
                  </View>
                </Pressable>
              );
            })}
            {mode === 'external' && isAlBashaOrder(order) && (
              <View style={{ paddingTop: 8 }}>
                <AlBashaCancel key={String(order.orderId)} order={order} disabled={checking} />
              </View>
            )}
            {!!notice && (
              <Text accessibilityLiveRegion="polite" style={s.notice}>
                {notice}
              </Text>
            )}
            {!!(error || waybill.error) && (
              <Text accessibilityRole="alert" style={s.error}>
                {error || waybill.error}
              </Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0E2A2266' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 8,
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    alignSelf: 'center',
  },
  grab: { width: 40, height: 4, borderRadius: 4, backgroundColor: p.border, alignSelf: 'center' },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 4 },
  title: { fontFamily: t.bold, fontSize: 17, lineHeight: 26, color: p.deep, textAlign: 'right' },
  sub: { fontSize: 13, color: p.muted, textAlign: 'right' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F3F0',
  },
  item: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
  },
  label: { fontFamily: t.medium, fontSize: 15, color: p.ink, textAlign: 'right' },
  reason: { fontSize: 12, lineHeight: 18, color: p.muted, textAlign: 'right' },
  notice: { color: p.primary, fontSize: 13, textAlign: 'right', paddingTop: 6 },
  error: { color: p.danger, fontSize: 13, textAlign: 'right', paddingTop: 6 },
});
