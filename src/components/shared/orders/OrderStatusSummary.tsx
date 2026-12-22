import { View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import type { Order } from '@/types/models';
import type { DeliveryMode } from '@/domain/order-workflow';
import { orderStatusPresentation } from '@/domain/order-status-presentation';
import { carrierReference, isAlBashaOrder } from '@/domain/order-carrier';
import { shipmentCode } from '@/domain/external-order-policy';
const tones = {
  neutral: ['#F0F3F2', '#596B63'],
  success: ['#EAF6EF', '#147D64'],
  warning: ['#FFF3DD', '#86551D'],
  info: ['#ECF3FE', '#285C94'],
  danger: ['#FCECEC', '#B83D3D'],
};
/** Zuhal itself put the shipment on hold, whatever the local order status is. */
export const stuckAtZuhal = (order: Order, mode: DeliveryMode) =>
  mode === 'external' && !isAlBashaOrder(order) && shipmentCode(order.oliveryStatus) === 'stuck';

export function OrderStatusSummary({
  order,
  mode,
  showMode = true,
  showShipment = true,
}: {
  order: Order;
  mode: DeliveryMode;
  showMode?: boolean;
  /** The shipment-number chip; off where the screen already prints the reference. */
  showShipment?: boolean;
}) {
  const alBasha = mode === 'external' && isAlBashaOrder(order);
  const rows: { title: string; value?: string | null; source: 'internal' | 'external' }[] = [
    { title: 'حالة الطلب', value: order.status, source: 'internal' },
  ];
  const tracking: typeof rows = alBasha
    ? // Al Basha reports in its own words; there is no separate Zuhal or delivery status.
      order.alBashaStatus
      ? [{ title: 'حالة الباشا', value: order.alBashaStatus, source: 'external' }]
      : []
    : mode === 'external'
      ? [
          { title: 'حالة زحل', value: order.oliveryStatus, source: 'external' },
          { title: 'حالة التوصيل', value: order.deliveryStatus, source: 'external' },
        ]
      : order.deliveryStatus
        ? [{ title: 'حالة التوصيل', value: order.deliveryStatus, source: 'internal' }]
        : [];
  const shipment = showShipment && mode === 'external' ? carrierReference(order) : null;
  const stuck = stuckAtZuhal(order, mode);
  return (
    <View style={{ gap: 8 }}>
      {showMode && (
        <Text style={{ fontSize: 12, color: '#677A70' }}>
          {mode === 'internal'
            ? 'توصيل داخلي'
            : mode === 'external'
              ? alBasha
                ? 'توصيل الباشا'
                : 'حالة زحل'
              : 'نوع التوصيل غير محدد'}
          {order.orderType?.toLowerCase() === 'return' ? ' · طلب مرتجع' : ''}
        </Text>
      )}
      {[...rows, ...tracking].map((row) => {
        const item = orderStatusPresentation(row.value, row.source);
        const [backgroundColor, color] = tones[item.tone];
        return (
          <View key={row.title} style={{ gap: 4, alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 12, color: '#677A70' }}>{row.title}</Text>
            <View
              style={{
                backgroundColor,
                borderRadius: 10,
                paddingHorizontal: 10,
                paddingVertical: 6,
                maxWidth: '100%',
              }}
            >
              <Text style={{ color, fontSize: 13, lineHeight: 22, flexShrink: 1 }}>
                {row.value?.trim()
                  ? item.label
                  : mode === 'external' && row.title === 'حالة التوصيل'
                    ? 'لا توجد حالة توصيل منفصلة لهذه المرحلة'
                    : 'غير متاحة حاليًا'}
              </Text>
            </View>
          </View>
        );
      })}
      {shipment && (
        <View
          testID={`shipment-reference-${order.orderId}`}
          accessibilityLabel={`رقم شحنة ${shipment.name} ${shipment.reference}`}
          style={{
            flexDirection: 'row-reverse',
            alignItems: 'center',
            alignSelf: 'flex-end',
            gap: 6,
            borderWidth: 1,
            borderColor: '#DFE8E1',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 5,
            maxWidth: '100%',
          }}
        >
          <Icon name="truck-fast-outline" size={16} color="#147D64" />
          <Text style={{ fontSize: 12, color: '#103E32' }}>{shipment.name}</Text>
          <Text
            selectable
            numberOfLines={1}
            style={{ fontSize: 13, color: '#103E32', writingDirection: 'ltr', flexShrink: 1 }}
          >
            {`\u200E#${shipment.reference}`}
          </Text>
        </View>
      )}
      {stuck && (
        <View
          testID={`zuhal-stuck-${order.orderId}`}
          style={{
            flexDirection: 'row-reverse',
            alignItems: 'flex-start',
            gap: 6,
            backgroundColor: '#FFF3DD',
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 7,
          }}
        >
          <Icon name="alert-circle-outline" size={17} color="#86551D" />
          <Text style={{ flex: 1, fontSize: 12, lineHeight: 21, color: '#86551D' }}>
            {order.oliveryRejectReason
              ? `الشحنة معلّقة لدى زحل: ${order.oliveryRejectReason}`
              : 'الشحنة معلّقة لدى زحل. لم يُرسل سبب التعليق.'}
          </Text>
        </View>
      )}
    </View>
  );
}
