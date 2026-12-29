import { CustomText, HeaderComponent, ScreenContainer } from '@/components/shared';
import { Button } from '@/components/shared/ui';
import { useSession } from '@/hooks/shared/use-session';
import { can } from '@/auth/permissions';
import { isMerchantRole } from '@/auth/roles';
import { AsyncState } from '@/components/shared/AsyncState';
import { useOrderBrowse } from '@/hooks/shared/use-order-browse';
import type { useOrderList } from '@/hooks/shared/use-order-list';
import type { ScreenProps } from '@/navigation/use-screen-props';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet } from 'react-native';
import { DateRangeSheet } from '@/components/shared/DateRangeSheet';
import { periodLabel } from '@/domain/home-orders';
import {
  collectCreators,
  creatorFilterLabel,
  filterByCreator,
  isMerchantAccount,
  orderCreatorLabel,
  type CreatorChoice,
} from '@/domain/order-creator';
import { CreatorFilterSheet } from '@/components/shared/orders/CreatorFilterSheet';
import { OrderListCard } from '@/components/shared/orders/OrderListCard';
import { OrderListToolbar } from '@/components/shared/orders/OrderListToolbar';
import { OrderQuickActions } from '@/components/shared/orders/OrderQuickActions';
import { OrderFiltersSheet, deliveryChips } from '@/components/shared/orders/OrderFiltersSheet';
import { OrderStatusSheet } from '@/components/shared/orders/OrderStatusSheet';
import { useChangeOrderStatusMutation } from '@/api/shared/orders';
import { useMerchantEmployeesQuery } from '@/api/merchant/employees';
import { merchantAccess } from '@/domain/merchant-access';
import type { Id, Order } from '@/types/models';
type Props = ScreenProps & {
  title: string;
  controller: ReturnType<typeof useOrderList>;
  summary?: React.ReactNode;
};
export default function OrdersScreen({ navigation, title, controller, summary }: Props) {
  const { role, userData } = useSession();
  // Merchant accounts: the owner and each employee can show one employee's orders, by name.
  const merchantAccount = isMerchantAccount(role);
  const { creator, setCreator } = controller;
  const [pickingCreator, setPickingCreator] = useState(false);
  const [pickingDates, setPickingDates] = useState(false);
  const range = controller.range;
  const scoped = useMemo(
    () => filterByCreator(controller.orders, creator, userData),
    [controller.orders, creator, userData],
  );
  // The owner reads the employee list; an employee learns colleagues' names from the orders seen.
  const ownerId = String(userData?.userId ?? '');
  const employees = useMerchantEmployeesQuery(ownerId, {
    skip: !merchantAccess(userData, ownerId),
  });
  // Names stay in the picker after switching filters, so the next employee is one tap away.
  const [seen, setSeen] = useState<CreatorChoice[]>([]);
  const nextSeen = collectCreators(seen, controller.orders);
  // Adjusting state while rendering (not in an effect); it settles once no new name appears.
  if (
    nextSeen.length !== seen.length ||
    nextSeen.some((choice, index) => choice.name !== seen[index].name)
  )
    setSeen(nextSeen);
  const choices = useMemo(() => {
    const self =
      role === 'MerchantEmployee' && userData?.userId != null
        ? [
            {
              id: String(userData.userId),
              name:
                [userData.firstName, userData.lastName].filter(Boolean).join(' ').trim() || 'أنا',
            },
          ]
        : [];
    // Later entries win: the owner's employee list has the authoritative names.
    return collectCreators(
      [...self, ...seen, ...(employees.data ?? []).map(({ id, name }) => ({ id, name }))],
      [],
    );
  }, [role, userData, seen, employees.data]);
  const browse = useOrderBrowse(scoped);
  const [filtering, setFiltering] = useState(false);
  const [actionsFor, setActionsFor] = useState<Order | null>(null);
  const [statusFor, setStatusFor] = useState<Id | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveStatus, statusResult] = useChangeOrderStatusMutation();
  const rangeLabel = range ? periodLabel({ kind: 'range', ...range }) : null;
  const chips = [
    ...(merchantAccount && creator.kind !== 'all'
      ? [
          {
            key: 'creator',
            label: `منشئ الطلب: ${creatorFilterLabel(creator, userData)}`,
            onClear: () => setCreator({ kind: 'all' }),
          },
        ]
      : []),
    ...deliveryChips(browse.delivery),
  ];
  return (
    <ScreenContainer>
      <HeaderComponent title={title} showBack={false} />
      <FlatList
        ListHeaderComponent={
          <>
            <OrderListToolbar
              count={browse.orders.length}
              partial={controller.hasMore}
              search={browse.search}
              onSearch={browse.setSearch}
              filterCount={browse.filterCount + (merchantAccount && creator.kind !== 'all' ? 1 : 0)}
              onFilters={() => setFiltering(true)}
              range={{
                label: rangeLabel,
                onPick: () => setPickingDates(true),
                onClear: () => controller.setRange(null),
              }}
              archive={browse.archive}
              onArchive={browse.setArchive}
              chips={chips}
            />
            {summary}
            {saved && (
              <CustomText accessibilityLiveRegion="polite" style={styles.saved}>
                تم تحديث حالة الطلب.
              </CustomText>
            )}
            <AsyncState
              loading={controller.loading}
              error={controller.error}
              onRetry={controller.refresh}
            />
          </>
        }
        data={browse.orders}
        keyExtractor={(item) => String(item.orderId)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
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
            <AsyncState
              empty={browse.archive ? 'لا توجد طلبات منتهية في الأرشيف' : 'لا توجد طلبات مطابقة'}
            />
          ) : null
        }
        renderItem={({ item }) => (
          <OrderListCard
            order={item}
            mode={browse.modeOf(item)}
            creator={merchantAccount ? orderCreatorLabel(item, userData) : null}
            showProfit={can(role, 'profit.read')}
            onOpen={() => navigation.navigate('OrderDetails', { orderId: item.orderId })}
            onMore={() => {
              setSaved(false);
              setActionsFor(item);
            }}
          />
        )}
      />
      {actionsFor && (
        <OrderQuickActions
          key={String(actionsFor.orderId)}
          order={actionsFor}
          mode={browse.modeOf(actionsFor)}
          archived={browse.archived(actionsFor)}
          onClose={() => setActionsFor(null)}
          onOpen={() => {
            setActionsFor(null);
            navigation.navigate('OrderDetails', { orderId: actionsFor.orderId });
          }}
          onEdit={() => {
            setActionsFor(null);
            navigation.navigate('EditOrder', { orderId: actionsFor.orderId });
          }}
          onUpdateStatus={() => {
            setActionsFor(null);
            setStatusFor(actionsFor.orderId);
          }}
        />
      )}
      {statusFor != null && (
        <OrderStatusSheet
          key={String(statusFor)}
          orderId={statusFor}
          variant={isMerchantRole(role) ? 'merchant' : 'sales'}
          saving={statusResult.isLoading}
          save={(args) => saveStatus(args).unwrap()}
          onClose={() => setStatusFor(null)}
          onSaved={() => {
            setStatusFor(null);
            setSaved(true);
          }}
        />
      )}
      {filtering && (
        <OrderFiltersSheet
          delivery={browse.delivery}
          creator={
            merchantAccount
              ? {
                  label: creatorFilterLabel(creator, userData),
                  active: creator.kind !== 'all',
                  onPress: () => {
                    setFiltering(false);
                    setPickingCreator(true);
                  },
                }
              : undefined
          }
          onClose={() => setFiltering(false)}
        />
      )}
      {pickingCreator && (
        <CreatorFilterSheet
          value={creator}
          choices={choices}
          viewer={userData}
          loadingChoices={employees.isLoading}
          onClose={() => setPickingCreator(false)}
          onPick={(next) => {
            setPickingCreator(false);
            setCreator(next);
          }}
        />
      )}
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
  list: { padding: 16, paddingBottom: 32 },
  saved: { color: '#147D64', fontSize: 13, marginBottom: 10, textAlign: 'right' },
});
