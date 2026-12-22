import { OrderActions } from '@/components/shared/orders/OrderActions';
import { CustomText, HeaderComponent, ScreenContainer, OrderCard } from '@/components/shared';
import { Button } from '@/components/shared/ui';
import { useSession } from '@/hooks/shared/use-session';
import { can } from '@/auth/permissions';
import { AsyncState } from '@/components/shared/AsyncState';
import { OrderDeliveryFilters } from '@/components/shared/orders/OrderDeliveryFilters';
import { useOrderDeliveryFilters } from '@/hooks/shared/use-order-delivery-filters';
import { resolveDeliveryMode } from '@/domain/order-delivery-list';
import type { useOrderList } from '@/hooks/shared/use-order-list';
import type { ScreenProps } from '@/navigation/use-screen-props';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { DateRangeSheet } from '@/components/shared/DateRangeSheet';
import { periodLabel } from '@/domain/home-orders';
import {
  filterByCreator,
  isMerchantAccount,
  orderCreatorLabel,
  type CreatorFilter,
} from '@/domain/order-creator';
type Props = ScreenProps & {
  title: string;
  controller: ReturnType<typeof useOrderList>;
  summary?: React.ReactNode;
};
export default function OrdersScreen({ navigation, title, controller, summary }: Props) {
  const { role, userData } = useSession();
  const [search, setSearch] = useState('');
  // Merchant accounts: the owner and each employee can separate their own orders from the rest.
  const merchantAccount = isMerchantAccount(role);
  const [creator, setCreator] = useState<CreatorFilter>('all');
  const [pickingDates, setPickingDates] = useState(false);
  const range = controller.range;
  const scoped = useMemo(
    () => filterByCreator(controller.orders, creator, userData),
    [controller.orders, creator, userData],
  );
  const creatorOptions: { value: CreatorFilter; label: string }[] = [
    { value: 'all', label: 'الكل' },
    { value: 'mine', label: 'طلباتي' },
    { value: 'others', label: role === 'Merchant' ? 'طلبات الموظفين' : 'طلبات الآخرين' },
  ];
  const delivery = useOrderDeliveryFilters(scoped);
  const filtered = useMemo(
    () =>
      delivery.orders.filter((order) =>
        `${order.orderId} ${order.customerName} ${order.customerMobile ?? ''}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [delivery.orders, search],
  );
  return (
    <ScreenContainer>
      <HeaderComponent title={title} showBack={false} />
      {can(role, 'orders.create') && (
        <Button
          title="إنشاء طلب جديد"
          onPress={() => navigation.navigate('CreateOrder')}
          style={{ marginHorizontal: 18, marginBottom: 12 }}
        />
      )}
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="ابحث في الطلبات المحملة بالرقم أو العميل"
      />
      <AsyncState
        loading={controller.loading}
        error={controller.error}
        onRetry={controller.refresh}
      />
      <FlatList
        ListHeaderComponent={
          <>
            <View style={styles.dates}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  range
                    ? `الفترة ${periodLabel({ kind: 'range', ...range })}، اضغط للتغيير`
                    : 'تحديد فترة من تاريخ إلى تاريخ'
                }
                onPress={() => setPickingDates(true)}
                style={[styles.dateButton, !!range && styles.dateActive]}
              >
                <Icon name="calendar-range" size={19} color={range ? '#fff' : '#147D64'} />
                <CustomText
                  numberOfLines={1}
                  style={{ fontSize: 13, color: range ? '#fff' : '#103E32', flexShrink: 1 }}
                >
                  {range ? periodLabel({ kind: 'range', ...range }) : 'كل التواريخ · من – إلى'}
                </CustomText>
              </Pressable>
              {!!range && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="إلغاء فلتر التاريخ"
                  onPress={() => controller.setRange(null)}
                  style={styles.dateClear}
                >
                  <Icon name="close" size={20} color="#103E32" />
                </Pressable>
              )}
            </View>
            {merchantAccount && (
              <View style={styles.creators} accessibilityRole="radiogroup">
                {creatorOptions.map((option) => {
                  const selected = creator === option.value;
                  const count = filterByCreator(controller.orders, option.value, userData).length;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="radio"
                      accessibilityLabel={`${option.label} ${count}`}
                      aria-checked={selected}
                      onPress={() => setCreator(option.value)}
                      style={[styles.creator, selected && styles.creatorSelected]}
                    >
                      <CustomText
                        style={{ fontSize: 13, color: selected ? '#fff' : '#103E32' }}
                        numberOfLines={1}
                      >
                        {option.label} · {count}
                      </CustomText>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <OrderDeliveryFilters controller={delivery} />
            {summary}
            <CustomText style={{ fontSize: 12, marginBottom: 12 }}>
              النتائج والفلاتر ضمن الطلبات المحمّلة: {filtered.length} طلب
            </CustomText>
          </>
        }
        data={filtered}
        keyExtractor={(item) => String(item.orderId)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={controller.fetching && !!controller.orders.length}
            onRefresh={controller.refresh}
          />
        }
        ListFooterComponent={
          controller.hasMore ? (
            <Button
              title="تحميل المزيد من الطلبات"
              loading={controller.fetching}
              onPress={controller.loadMore}
              secondary
            />
          ) : null
        }
        onEndReached={controller.error ? undefined : controller.loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          !controller.loading && !controller.error ? (
            <AsyncState empty="لا توجد طلبات مطابقة" />
          ) : null
        }
        renderItem={({ item }) => (
          <View style={{ marginBottom: 16 }}>
            <OrderCard
              order={item}
              mode={resolveDeliveryMode(item, delivery.areas)}
              creator={merchantAccount ? orderCreatorLabel(item, userData) : null}
              onPress={() => navigation.navigate('OrderDetails', { orderId: item.orderId })}
            />
            {can(role, 'orders.status') && (
              <OrderActions order={item} disabled={controller.fetching} />
            )}
          </View>
        )}
      />
      {pickingDates && (
        <DateRangeSheet
          from={range?.from}
          to={range?.to}
          title="طلبات من تاريخ إلى تاريخ"
          onClose={() => setPickingDates(false)}
          onApply={(from, to) => {
            setPickingDates(false);
            controller.setRange({ from, to });
          }}
        />
      )}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  search: {
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 14,
    backgroundColor: '#fff',
    textAlign: 'right',
    fontFamily: 'Tajawal-Regular',
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#DFE8E1',
  },
  filters: { padding: 16, gap: 8 },
  dates: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingTop: 12 },
  dateButton: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DFE8E1',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
  },
  dateActive: { backgroundColor: '#147D64', borderColor: '#147D64' },
  dateClear: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EDF6F1',
  },
  creators: { flexDirection: 'row-reverse', gap: 8, paddingTop: 12 },
  creator: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#DFE8E1',
    backgroundColor: '#fff',
    paddingHorizontal: 8,
  },
  creatorSelected: { backgroundColor: '#103E32', borderColor: '#103E32' },
  pill: { padding: 10, borderRadius: 16, backgroundColor: '#fff' },
  selected: { backgroundColor: '#DAEDE2' },
  list: { padding: 16, paddingBottom: 32 },
  card: { padding: 20, borderRadius: 16, backgroundColor: '#fff', marginBottom: 12, gap: 8 },
  title: { fontWeight: 'bold', color: '#147D64' },
});
