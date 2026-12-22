import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from './CustomText';
import { Button } from './ui';
import { dayKey, daysBetween, parseDay, rangeError } from '@/domain/home-orders';
import { useReducedMotion } from '@/hooks/shared/use-reduced-motion';
import { palette as p, typography as t } from '@/theme/tokens';

// Saturday-first week, laid out right to left.
const WEEK = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
const longDay = (value: string) =>
  parseDay(value)?.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) ?? '';

/** A from–to day picker. Days are local calendar days as YYYY-MM-DD; the future is disabled. */
export function DateRangeSheet({
  from,
  to,
  title = 'اختر الفترة',
  onClose,
  onApply,
}: {
  from?: string;
  to?: string;
  title?: string;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const today = useMemo(() => new Date(), []);
  const todayKey = dayKey(today);
  const [start, setStart] = useState<string | null>(from ?? null);
  const [end, setEnd] = useState<string | null>(to ?? null);
  const [month, setMonth] = useState(() => {
    const anchor = parseDay(to ?? from ?? '') ?? today;
    return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  });
  const cells = useMemo(() => {
    const lead = (month.getDay() + 1) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const list: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let day = 1; day <= count; day++)
      list.push(dayKey(new Date(month.getFullYear(), month.getMonth(), day)));
    while (list.length % 7) list.push(null);
    return Array.from({ length: list.length / 7 }, (_, row) => list.slice(row * 7, row * 7 + 7));
  }, [month]);
  const pick = (day: string) => {
    if (!start || end || day < start) {
      setStart(day);
      setEnd(null);
    } else setEnd(day);
  };
  const last = end ?? start;
  const error = start && last ? rangeError(start, last, today) : null;
  const nextMonthStart = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const canGoNext = dayKey(nextMonthStart) <= todayKey;
  const shift = (delta: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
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
          testID="date-range-sheet"
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={s.header}>
            <Text accessibilityRole="header" style={s.title}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق اختيار الفترة"
              onPress={onClose}
              style={s.round}
            >
              <Icon name="close" size={22} color={p.deep} />
            </Pressable>
          </View>
          <View style={s.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="الشهر السابق"
              onPress={() => shift(-1)}
              style={s.round}
            >
              <Icon name="chevron-right" size={24} color={p.deep} />
            </Pressable>
            <Text style={s.month} accessibilityLiveRegion="polite">
              {month.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="الشهر التالي"
              disabled={!canGoNext}
              onPress={() => shift(1)}
              style={[s.round, !canGoNext && { opacity: 0.35 }]}
            >
              <Icon name="chevron-left" size={24} color={p.deep} />
            </Pressable>
          </View>
          <View style={s.week}>
            {WEEK.map((name) => (
              <Text key={name} style={s.weekday}>
                {name}
              </Text>
            ))}
          </View>
          {cells.map((row, index) => (
            <View key={index} style={s.week}>
              {row.map((day, column) => {
                if (!day) return <View key={column} style={s.cell} />;
                const future = day > todayKey;
                const edge = day === start || day === end;
                const inside = !!start && !!end && day > start && day < end;
                return (
                  <Pressable
                    key={day}
                    testID={`day-${day}`}
                    accessibilityRole="button"
                    accessibilityLabel={longDay(day)}
                    accessibilityState={{ selected: edge || inside, disabled: future }}
                    disabled={future}
                    onPress={() => pick(day)}
                    style={[s.cell, inside && s.inside, edge && s.edge, future && { opacity: 0.3 }]}
                  >
                    <Text
                      style={[
                        s.day,
                        edge && { color: '#fff', fontFamily: t.bold },
                        day === todayKey && !edge && { color: p.primary, fontFamily: t.bold },
                      ]}
                    >
                      {Number(day.slice(8))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Text style={s.summary} accessibilityLiveRegion="polite">
            {!start
              ? 'اضغط على يوم البداية ثم يوم النهاية.'
              : !end
                ? `البداية: ${longDay(start)} · اختر يوم النهاية، أو طبّق ليوم واحد.`
                : `من ${longDay(start)} إلى ${longDay(end)} · ${daysBetween(parseDay(start)!, parseDay(end)!)} يومًا`}
          </Text>
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <Button
            title="تطبيق الفترة"
            disabled={!start || !!error}
            onPress={() => start && last && onApply(start, last)}
          />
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
    paddingTop: 18,
    gap: 10,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: t.bold, fontSize: 19, lineHeight: 29, color: p.deep },
  month: { fontFamily: t.bold, fontSize: 16, color: p.deep },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F3F0',
  },
  week: { flexDirection: 'row-reverse', gap: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, color: p.muted },
  cell: { flex: 1, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  inside: { backgroundColor: '#E2F6EC' },
  edge: { backgroundColor: p.primary },
  day: { fontSize: 15, color: p.ink },
  summary: { fontSize: 13, lineHeight: 22, color: p.muted, textAlign: 'right' },
  error: { fontSize: 13, lineHeight: 22, color: p.danger, textAlign: 'right' },
});
