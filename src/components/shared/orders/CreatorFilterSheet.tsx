import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '../CustomText';
import { useReducedMotion } from '@/hooks/shared/use-reduced-motion';
import {
  creatorChoices,
  creatorFilterLabel,
  type CreatorChoice,
  type CreatorFilter,
} from '@/domain/order-creator';
import { palette as p, typography as t } from '@/theme/tokens';

type Viewer = { role?: string | null; userId?: unknown } | null | undefined;
const present = (v: unknown) =>
  (typeof v === 'number' && v > 0) || (typeof v === 'string' && !!v.trim());

/**
 * Pick whose orders to show inside a merchant account, in two steps: all orders, my own (the
 * owner's, or the employee's), the owner's (for an employee), or "the employees' orders", which
 * opens the second step: every employee, or one employee picked by name.
 */
export function CreatorFilterSheet({
  value,
  choices,
  viewer,
  loadingChoices,
  onClose,
  onPick,
}: {
  value: CreatorFilter;
  choices: CreatorChoice[];
  viewer: Viewer;
  loadingChoices?: boolean;
  onClose: () => void;
  onPick: (filter: CreatorFilter) => void;
}) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const merchant = viewer?.role === 'Merchant';
  const self = !merchant && present(viewer?.userId) ? String(viewer?.userId) : null;
  const mine = value.kind === 'employee' && !!self && value.id === self;
  const [step, setStep] = useState<'main' | 'employees'>(
    (value.kind === 'employee' && !mine) || value.kind === 'employees' ? 'employees' : 'main',
  );
  const [search, setSearch] = useState(value.kind === 'employee' && !value.id ? value.name : '');
  const typed = search.trim();
  const people = creatorChoices(choices, viewer, typed);
  const row = (
    key: string,
    label: string,
    selected: boolean,
    onPress: () => void,
    icon: string,
    trailing?: string,
  ) => (
    <Pressable
      key={key}
      accessibilityRole={trailing ? 'button' : 'radio'}
      aria-checked={trailing ? undefined : selected}
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.row, selected && s.rowSelected]}
    >
      <Icon
        name={icon as 'account'}
        size={20}
        color={selected ? '#fff' : p.primary}
        style={{ marginLeft: 10 }}
      />
      <Text numberOfLines={1} style={[s.rowText, selected && { color: '#fff' }]}>
        {label}
      </Text>
      {trailing ? (
        <Icon name={trailing as 'chevron-left'} size={22} color={selected ? '#fff' : p.primary} />
      ) : (
        selected && <Icon name="check" size={20} color="#fff" />
      )}
    </Pressable>
  );
  const employeesPicked = (value.kind === 'employee' && !mine) || value.kind === 'employees';
  return (
    <Modal
      transparent
      visible
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={step === 'employees' ? () => setStep('main') : onClose}
    >
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View
          accessibilityViewIsModal
          testID="creator-filter-sheet"
          style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}
        >
          <View style={s.header}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              {step === 'employees' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="رجوع لاختيارات منشئ الطلب"
                  onPress={() => setStep('main')}
                  style={s.round}
                >
                  <Icon name="arrow-right" size={22} color={p.deep} />
                </Pressable>
              )}
              <Text accessibilityRole="header" style={s.title}>
                {step === 'employees' ? 'طلبات الموظفين' : 'طلبات مَن؟'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق اختيار منشئ الطلب"
              onPress={onClose}
              style={s.round}
            >
              <Icon name="close" size={22} color={p.deep} />
            </Pressable>
          </View>
          {step === 'main' ? (
            <View accessibilityRole="radiogroup">
              {row(
                'all',
                'كل الطلبات',
                value.kind === 'all',
                () => onPick({ kind: 'all' }),
                'format-list-bulleted',
              )}
              {merchant
                ? row(
                    'owner',
                    'طلباتي',
                    value.kind === 'owner',
                    () => onPick({ kind: 'owner' }),
                    'store',
                  )
                : self &&
                  row(
                    'mine',
                    'طلباتي',
                    mine,
                    () =>
                      onPick({
                        kind: 'employee',
                        id: self,
                        name: choices.find((c) => c.id === self)?.name ?? '',
                      }),
                    'account',
                  )}
              {!merchant &&
                row(
                  'owner',
                  'طلبات صاحب الحساب',
                  value.kind === 'owner',
                  () => onPick({ kind: 'owner' }),
                  'store',
                )}
              {row(
                'employees',
                employeesPicked
                  ? `طلبات الموظفين: ${creatorFilterLabel(value, viewer)}`
                  : 'طلبات الموظفين',
                employeesPicked,
                () => setStep('employees'),
                'account-group',
                'chevron-left',
              )}
            </View>
          ) : (
            <>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="ابحث باسم الموظف"
                accessibilityLabel="ابحث باسم الموظف"
                returnKeyType="search"
                onSubmitEditing={() => typed && onPick({ kind: 'employee', id: null, name: typed })}
                style={s.search}
              />
              <View accessibilityRole="radiogroup" style={{ flexShrink: 1 }}>
                <FlatList
                  keyboardShouldPersistTaps="handled"
                  data={people}
                  keyExtractor={(item) => item.id}
                  ListHeaderComponent={
                    <>
                      {!typed &&
                        row(
                          'employees',
                          'كل الموظفين',
                          value.kind === 'employees',
                          () => onPick({ kind: 'employees' }),
                          'account-group',
                        )}
                      {!!typed &&
                        row(
                          'typed',
                          `كل موظف اسمه يحتوي «${typed}»`,
                          value.kind === 'employee' && !value.id && value.name === typed,
                          () => onPick({ kind: 'employee', id: null, name: typed }),
                          'magnify',
                        )}
                    </>
                  }
                  renderItem={({ item }) =>
                    row(
                      item.id,
                      item.label,
                      value.kind === 'employee' && value.id === item.id,
                      () => onPick({ kind: 'employee', id: item.id, name: item.name }),
                      'account',
                    )
                  }
                  ListEmptyComponent={
                    <Text style={s.hint}>
                      {loadingChoices
                        ? 'جارٍ تحميل أسماء الموظفين…'
                        : typed
                          ? 'لا يوجد موظف بهذا الاسم في القائمة؛ اختر البحث بالاسم بالأعلى.'
                          : 'لا توجد أسماء موظفين بعد.'}
                    </Text>
                  }
                />
              </View>
            </>
          )}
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
    maxHeight: '80%',
    alignSelf: 'center',
  },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: t.bold, fontSize: 19, lineHeight: 29, color: p.deep },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F3F0',
  },
  search: {
    borderRadius: 12,
    padding: 13,
    backgroundColor: '#F7FAF8',
    textAlign: 'right',
    fontFamily: 'Tajawal-Regular',
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  row: {
    minHeight: 48,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 6,
    backgroundColor: '#F4F8F5',
  },
  rowSelected: { backgroundColor: p.deep },
  rowText: { flex: 1, fontSize: 15, color: p.ink, textAlign: 'right' },
  hint: { fontSize: 13, lineHeight: 22, color: p.muted, textAlign: 'right', paddingVertical: 8 },
});
