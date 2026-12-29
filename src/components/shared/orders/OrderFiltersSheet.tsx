import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import { Button } from '../ui';
import { useReducedMotion } from '@/hooks/shared/use-reduced-motion';
import {
  INTERNAL_DELIVERY_STATUSES,
  EXTERNAL_DELIVERY_STATUSES,
  orderStatusPresentation,
} from '@/domain/order-status-presentation';
import type { useOrderDeliveryFilters } from '@/hooks/shared/use-order-delivery-filters';
import type { DeliveryFilter } from '@/domain/order-delivery-list';
import { palette as p, typography as t } from '@/theme/tokens';

type Delivery = ReturnType<typeof useOrderDeliveryFilters>;
export const DELIVERY_TABS: [DeliveryFilter, string][] = [
  ['all', 'الكل'],
  ['internal', 'داخلي'],
  ['external', 'زحل'],
  ['albasha', 'الباشا'],
];
type Group = {
  title: string;
  catalog: Record<string, { label: string }>;
  selected: string[];
  update: (value: string[]) => void;
  empty?: string;
};

/** The status groups of the chosen tab: the carrier's own status, then Waseet's. */
function statusGroups(delivery: Delivery): Group[] {
  const local: Group = {
    title: 'حالة الطلب داخل الوسيط الذكي',
    catalog: INTERNAL_DELIVERY_STATUSES,
    selected: delivery.localStatuses,
    update: delivery.setLocalStatuses,
  };
  if (delivery.mode === 'external')
    return [
      {
        title: 'حالة زحل',
        catalog: EXTERNAL_DELIVERY_STATUSES,
        selected: delivery.statuses,
        update: delivery.setStatuses,
      },
      local,
    ];
  if (delivery.mode === 'albasha')
    return [
      {
        title: 'حالة الباشا',
        // Al Basha has no fixed catalog: offer the wording its loaded orders carry.
        catalog: Object.fromEntries(
          delivery.alBashaStatuses.map((text) => [text, { label: text }]),
        ),
        empty: 'لا توجد حالات من الباشا في الطلبات المحمّلة بعد.',
        selected: delivery.statuses,
        update: delivery.setStatuses,
      },
      local,
    ];
  return [
    {
      title: 'حالة الطلب',
      catalog: INTERNAL_DELIVERY_STATUSES,
      selected: delivery.statuses,
      update: delivery.setStatuses,
    },
  ];
}

/** Chips for the filters set in the sheet, each removable on its own. */
export function deliveryChips(delivery: Delivery) {
  const tab = DELIVERY_TABS.find(([mode]) => mode === delivery.mode);
  const label = (code: string, source: 'internal' | 'external') =>
    delivery.mode === 'albasha' && source === 'external'
      ? code
      : orderStatusPresentation(code, source).label;
  const carrierSource = delivery.mode === 'external' || delivery.mode === 'albasha';
  return [
    ...(delivery.mode !== 'all' && tab
      ? [{ key: 'mode', label: tab[1], onClear: () => delivery.setMode('all') }]
      : []),
    ...delivery.statuses.map((code) => ({
      key: `s-${code}`,
      label: label(code, carrierSource ? 'external' : 'internal'),
      onClear: () => delivery.setStatuses(delivery.statuses.filter((value) => value !== code)),
    })),
    ...delivery.localStatuses.map((code) => ({
      key: `l-${code}`,
      label: `الوسيط: ${label(code, 'internal')}`,
      onClear: () =>
        delivery.setLocalStatuses(delivery.localStatuses.filter((value) => value !== code)),
    })),
  ];
}

/**
 * One sheet for every list filter: delivery type, the order's creator (merchant accounts) and
 * statuses. Changes apply as they are made; "عرض النتائج" closes the sheet.
 */
export function OrderFiltersSheet({
  delivery,
  creator,
  onClose,
}: {
  delivery: Delivery;
  /** The creator filter's current label and how to change it (merchant accounts only). */
  creator?: { label: string; active: boolean; onPress: () => void };
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const groups = statusGroups(delivery);
  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
    >
      <View style={[s.overlay, { paddingTop: insets.top + 16 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View
          accessibilityViewIsModal
          testID="order-filters-sheet"
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>
              فلترة الطلبات
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق الفلاتر"
              onPress={onClose}
              style={s.round}
            >
              <Icon name="close" size={22} color={p.deep} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ gap: 10 }}
          >
            <Text style={s.group}>نوع التوصيل</Text>
            <View style={s.tabs}>
              {DELIVERY_TABS.map(([mode, label]) => (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityLabel={`نوع التوصيل ${label}`}
                  accessibilityState={{ selected: delivery.mode === mode }}
                  onPress={() => delivery.setMode(mode)}
                  style={[s.tab, delivery.mode === mode && s.tabOn]}
                >
                  <Text style={[s.tabText, delivery.mode === mode && { color: '#fff' }]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!!delivery.areasQuery.error && (
              <Text style={s.hint}>
                تعذر تحميل المناطق؛ الطلبات بدون نوع مسجل تظهر ضمن «الكل».{' '}
                <Text
                  onPress={() => void delivery.areasQuery.refetch()}
                  style={{ color: p.primary }}
                >
                  إعادة المحاولة
                </Text>
              </Text>
            )}
            {creator && (
              <>
                <Text style={s.group}>منشئ الطلب</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`منشئ الطلب: ${creator.label}، اضغط للتغيير`}
                  onPress={creator.onPress}
                  style={[s.option, creator.active && s.optionOn]}
                >
                  <Icon name="account-search" size={20} color={p.primary} />
                  <Text style={{ flex: 1, textAlign: 'right' }}>{creator.label}</Text>
                  <Icon name="chevron-left" size={20} color={p.muted} />
                </Pressable>
              </>
            )}
            <TextInput
              accessibilityLabel="البحث في الحالات"
              placeholder="ابحث عن حالة…"
              placeholderTextColor={p.muted}
              value={search}
              onChangeText={setSearch}
              style={s.search}
            />
            {groups.map((group) => (
              <View key={group.title} style={{ gap: 8 }}>
                <Text style={s.group}>{group.title}</Text>
                {!!group.empty && !Object.keys(group.catalog).length && (
                  <Text style={s.hint}>{group.empty}</Text>
                )}
                {Object.entries(group.catalog)
                  .filter(([code, item]) => `${code} ${item.label}`.toLowerCase().includes(term))
                  .map(([code, item]) => {
                    const on = group.selected.includes(code);
                    return (
                      <Pressable
                        key={code}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`${group.title}: ${item.label}`}
                        accessibilityState={{ checked: on }}
                        onPress={() =>
                          group.update(
                            on
                              ? group.selected.filter((value) => value !== code)
                              : [...group.selected, code],
                          )
                        }
                        style={[s.option, on && s.optionOn]}
                      >
                        <Icon
                          name={on ? 'checkbox-marked' : 'checkbox-blank-outline'}
                          size={20}
                          color={p.primary}
                        />
                        <Text style={{ flex: 1, textAlign: 'right' }}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
              </View>
            ))}
          </ScrollView>
          <Button title="عرض النتائج" onPress={onClose} />
          <Button
            title="مسح الفلاتر"
            secondary
            onPress={() => {
              delivery.clear();
              setSearch('');
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#06261BAA', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '95%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, lineHeight: 32, fontFamily: t.bold, color: p.deep },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F3F0',
  },
  group: { fontFamily: t.bold, color: p.deep, textAlign: 'right' },
  tabs: { flexDirection: 'row-reverse', gap: 8 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: p.soft,
  },
  tabOn: { backgroundColor: p.primary },
  tabText: { color: p.deep, fontFamily: t.bold },
  search: {
    padding: 12,
    backgroundColor: '#F0F5F2',
    borderRadius: 12,
    textAlign: 'right',
    fontFamily: 'Tajawal-Regular',
  },
  option: {
    padding: 12,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#F7F9F7',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  },
  optionOn: { backgroundColor: '#DCEFE6' },
  hint: { fontSize: 12, color: p.muted, textAlign: 'right' },
});
