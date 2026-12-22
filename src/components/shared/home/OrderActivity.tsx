import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import { Button } from '../ui';
import { s } from './styles';
import { dailyOrders, periodLabel, type HomePeriod } from '@/domain/home-orders';
import { DateRangeSheet } from '../DateRangeSheet';
import type { Order } from '@/types/models';
import { palette as p } from '@/theme/tokens';
export function OrderActivity({
  period,
  days,
  from,
  data,
  busy,
  error,
  onPeriod,
  onRetry,
}: {
  period: HomePeriod;
  days: number;
  from: string;
  data?: Order[];
  busy: boolean;
  error: boolean;
  onPeriod: (value: HomePeriod) => void;
  onRetry: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const chartScroll = useRef<ScrollView>(null);
  const custom = period.kind === 'range';
  const all = period.kind === 'all';
  // For all orders the chart draws only the latest month.
  const chartLabel = all ? 'آخر 30 يومًا' : periodLabel(period);
  // Bars need room: longer periods scroll horizontally.
  const wide = days > 10;
  const buckets = useMemo(() => (data ? dailyOrders(data, from, days) : []), [data, from, days]);
  const max = Math.max(1, ...buckets.map((row) => row.count));
  const active = buckets.find((row) => row.key === selected);
  return (
    <View style={s.card} testID="order-activity">
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Text style={s.title}>حركة الطلبات</Text>
        <View style={s.segmented}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="كل الطلبات"
            accessibilityState={{ selected: all }}
            onPress={() => {
              setSelected(null);
              onPeriod({ kind: 'all' });
            }}
            style={[s.segment, all && { backgroundColor: p.primary }]}
          >
            <Text style={{ color: all ? '#fff' : p.muted, fontSize: 12 }}>الكل</Text>
          </Pressable>
          {([7, 30] as const).map((value) => {
            const active = period.kind === 'days' && value === period.days;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={`آخر ${value} أيام`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setSelected(null);
                  onPeriod({ kind: 'days', days: value });
                }}
                style={[s.segment, active && { backgroundColor: p.primary }]}
              >
                <Text style={{ color: active ? '#fff' : p.muted, fontSize: 12 }}>
                  {value === 7 ? '7 أيام' : '30 يومًا'}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="اختيار فترة من تاريخ إلى تاريخ"
            accessibilityState={{ selected: custom }}
            onPress={() => setPicking(true)}
            style={[
              s.segment,
              { flexDirection: 'row-reverse', gap: 4 },
              custom && { backgroundColor: p.primary },
            ]}
          >
            <Icon name="calendar-range" size={15} color={custom ? '#fff' : p.muted} />
            <Text style={{ color: custom ? '#fff' : p.muted, fontSize: 12 }}>من – إلى</Text>
          </Pressable>
        </View>
      </View>
      {busy ? (
        <View accessibilityLabel="جارٍ تحميل حركة الطلبات" style={{ gap: 16 }}>
          <View style={[s.skeleton, { width: '45%', alignSelf: 'flex-end' }]} />
          <View style={[s.skeleton, { height: 125 }]} />
        </View>
      ) : error ? (
        <View style={{ gap: 12 }}>
          <Text style={s.alert}>تعذر تحميل بيانات الفترة كاملة. أعد المحاولة لعرض رسم دقيق.</Text>
          <Button title="إعادة تحميل الرسم" secondary onPress={onRetry} />
        </View>
      ) : data?.length === 0 ? (
        <View style={s.empty}>
          <Icon name="chart-bar" size={36} color={p.primary} />
          <Text style={s.title}>
            {all ? 'لا توجد طلبات في آخر 30 يومًا' : 'لا توجد طلبات في هذه الفترة'}
          </Text>
          <Text style={s.caption}>ابدأ طلبًا جديدًا لتتابع نشاطك هنا.</Text>
        </View>
      ) : data ? (
        <>
          <View>
            <Text style={s.statNumber} testID="period-total">
              {data.length} طلبًا
            </Text>
            <Text style={s.caption} testID="period-label">
              {chartLabel} · حسب تاريخ الإنشاء
            </Text>
          </View>
          <ScrollView
            ref={chartScroll}
            horizontal
            // A long chart opens on its latest days, which is where the activity is.
            onContentSizeChange={() => {
              if (wide) chartScroll.current?.scrollToEnd({ animated: false });
            }}
            showsHorizontalScrollIndicator={wide}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <View style={{ flex: 1, minWidth: wide ? days * 35 : 0 }}>
              <View style={s.chart}>
                {buckets.map((row, index) => (
                  <Pressable
                    key={row.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${row.date.toLocaleDateString('ar-EG')}: ${row.count} طلب`}
                    accessibilityState={{ selected: selected === row.key }}
                    onPress={() => setSelected(row.key)}
                    style={s.barSlot}
                  >
                    <Text style={s.barText}>{row.count}</Text>
                    <View
                      style={[
                        s.bar,
                        {
                          height: Math.max(row.count ? 5 : 1, (row.count / max) * 106),
                          backgroundColor:
                            selected === row.key || index === buckets.length - 1
                              ? p.primary
                              : '#C6E7DB',
                        },
                      ]}
                    />
                  </Pressable>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 7, paddingHorizontal: 3 }}>
                {buckets.map((row) => (
                  <Text
                    key={row.key}
                    style={[
                      s.barText,
                      { flex: 1, minWidth: 27, textAlign: 'center', paddingTop: 6 },
                    ]}
                  >
                    {row.date.getDate()}
                  </Text>
                ))}
              </View>
            </View>
          </ScrollView>
          <Text style={s.caption} accessibilityLiveRegion="polite">
            {active
              ? `${active.date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })} · ${active.count} طلب`
              : wide
                ? 'اسحب الرسم أفقيًا، واضغط على اليوم لعرض تفاصيله'
                : 'اضغط على اليوم لعرض عدد الطلبات'}
          </Text>
        </>
      ) : null}
      {picking && (
        <DateRangeSheet
          from={custom ? period.from : undefined}
          to={custom ? period.to : undefined}
          title="فترة ملخص الطلبات"
          onClose={() => setPicking(false)}
          onApply={(start, end) => {
            setPicking(false);
            setSelected(null);
            onPeriod({ kind: 'range', from: start, to: end });
          }}
        />
      )}
    </View>
  );
}
