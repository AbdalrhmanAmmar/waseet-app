import { useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import { palette as p, typography as t } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Icon>['name'];
export type FilterChip = { key: string; label: string; onClear: () => void };

function ToolButton({
  icon,
  label,
  onPress,
  count = 0,
  active = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  count?: number;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label} (${count})` : label}
      onPress={onPress}
      style={({ pressed }) => [s.tool, active && s.toolOn, pressed && { opacity: 0.75 }]}
    >
      <Icon name={icon} size={21} color={active ? '#fff' : p.deep} />
      {count > 0 && (
        <View style={s.dot}>
          <Text style={s.dotText}>{count}</Text>
        </View>
      )}
    </Pressable>
  );
}

/**
 * The list's one-line toolbar: title and count, then search, filters and dates as icons. Under it
 * the chosen period, the archive switch and a chip per active filter.
 */
export function OrderListToolbar({
  title = 'الطلبات',
  count,
  partial,
  search,
  onSearch,
  filterCount,
  onFilters,
  range,
  archive,
  onArchive,
  chips,
}: {
  title?: string;
  count: number;
  /** More pages exist: counts and search cover the loaded orders only. */
  partial?: boolean;
  search: string;
  onSearch: (value: string) => void;
  filterCount: number;
  onFilters: () => void;
  /** The date period, where the list supports one. */
  range?: { label: string | null; onPick: () => void; onClear: () => void };
  archive: boolean;
  onArchive: (value: boolean) => void;
  chips: FilterChip[];
}) {
  const [searching, setSearching] = useState(!!search);
  const showSearch = searching || !!search;
  return (
    <View style={s.wrap}>
      <View style={s.top}>
        <View style={s.heading}>
          <Text accessibilityRole="header" style={s.title}>
            {archive ? 'الأرشيف' : title}
          </Text>
          <View style={s.badge} accessible accessibilityLabel={`عدد الطلبات ${count}`}>
            <Text style={s.badgeText}>{count.toLocaleString('en-US')}</Text>
          </View>
        </View>
        <ToolButton
          icon={showSearch ? 'magnify-close' : 'magnify'}
          label={showSearch ? 'إغلاق البحث' : 'بحث في الطلبات'}
          active={showSearch}
          onPress={() => {
            if (showSearch) onSearch('');
            setSearching(!showSearch);
          }}
        />
        <ToolButton
          icon="tune-variant"
          label="فلترة الحالات"
          count={filterCount}
          active={filterCount > 0}
          onPress={onFilters}
        />
        {range && (
          <ToolButton
            icon="calendar-month-outline"
            label={
              range.label ? `الفترة ${range.label}، اضغط للتغيير` : 'تحديد فترة من تاريخ إلى تاريخ'
            }
            active={!!range.label}
            onPress={range.onPick}
          />
        )}
      </View>
      {showSearch && (
        <View style={s.search}>
          <Icon name="magnify" size={20} color={p.muted} />
          <TextInput
            autoFocus={!search}
            accessibilityLabel="البحث في الطلبات"
            placeholder="ابحث برقم الطلب أو العميل أو الهاتف"
            placeholderTextColor={p.muted}
            value={search}
            onChangeText={onSearch}
            autoCorrect={false}
            returnKeyType="search"
            style={s.input}
          />
          {!!search && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مسح البحث"
              onPress={() => onSearch('')}
              hitSlop={8}
            >
              <Icon name="close" size={18} color={p.muted} />
            </Pressable>
          )}
        </View>
      )}
      <View style={s.sub}>
        <View style={s.archive}>
          <Text style={s.archiveText}>أرشيف</Text>
          <Switch
            accessibilityLabel="عرض الأرشيف: الطلبات المنتهية"
            value={archive}
            onValueChange={onArchive}
            trackColor={{ false: '#C9D5CE', true: p.primary }}
            thumbColor="#fff"
          />
        </View>
        {range?.label ? (
          <View style={s.period}>
            <Text numberOfLines={1} style={s.periodText}>
              {range.label}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إلغاء فلتر التاريخ"
              onPress={range.onClear}
              hitSlop={8}
            >
              <Icon name="close-circle" size={18} color={p.muted} />
            </Pressable>
          </View>
        ) : range ? (
          <Text style={s.periodText}>كل التواريخ</Text>
        ) : null}
      </View>
      {!!chips.length && (
        <View style={s.chips}>
          {chips.map((chip) => (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              accessibilityLabel={`إزالة فلتر ${chip.label}`}
              onPress={chip.onClear}
              style={({ pressed }) => [s.chip, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.chipText}>{chip.label}</Text>
              <Icon name="close" size={14} color={p.muted} />
            </Pressable>
          ))}
        </View>
      )}
      {partial && <Text style={s.hint}>الأعداد والبحث ضمن الطلبات المحمّلة حتى الآن.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10, paddingBottom: 12 },
  top: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  heading: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  title: { fontFamily: t.bold, fontSize: 20, lineHeight: 30, color: p.deep },
  badge: {
    backgroundColor: p.primary,
    borderRadius: 999,
    paddingHorizontal: 10,
    minWidth: 30,
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontFamily: t.bold, fontSize: 13, lineHeight: 22 },
  tool: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolOn: { backgroundColor: p.primary, borderColor: p.primary },
  dot: {
    position: 'absolute',
    top: -5,
    left: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: p.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: { color: '#fff', fontSize: 10, lineHeight: 14, fontFamily: t.bold },
  search: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: '#fff',
    borderRadius: 13,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    minHeight: 46,
    textAlign: 'right',
    fontFamily: 'Tajawal-Regular',
    fontSize: 15,
    color: p.ink,
  },
  sub: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  archive: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  archiveText: { fontFamily: t.medium, color: p.deep },
  period: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, flexShrink: 1 },
  periodText: { fontSize: 13, color: p.muted, writingDirection: 'ltr', flexShrink: 1 },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    backgroundColor: p.soft,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: { fontSize: 12, color: p.deep, fontFamily: t.medium },
  hint: { fontSize: 12, color: p.muted, textAlign: 'right' },
});
