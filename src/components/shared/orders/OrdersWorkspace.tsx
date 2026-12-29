import { useOrderBrowse } from '@/hooks/shared/use-order-browse';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '@/components/shared/CustomText';
import ScreenContainer from '@/components/shared/ScreenContainer';
import Images from '@/theme/images';
import type { useOrderWorkspace } from '@/hooks/shared/use-order-workspace';
import type { ComponentType } from 'react';
import type { OrderStatusSheetProps } from './OrderStatusSheet';
import { NotificationBell } from '@/components/shared/NotificationBell';
import { useSession } from '@/hooks/shared/use-session';
import { useScreenProps } from '@/navigation/use-screen-props';
import { useOrderStatusesQuery } from '@/api/shared/orders';
import { OrderListCard } from './OrderListCard';
import { OrderListToolbar } from './OrderListToolbar';
import { OrderQuickActions } from './OrderQuickActions';
import { OrderFiltersSheet, deliveryChips } from './OrderFiltersSheet';
import { colors as p, styles as s } from './workspace-styles';
import type { Id, Order } from '@/types/models';
export function OrdersWorkspace({
  controller,
  variant,
  StatusSheet,
}: {
  controller: ReturnType<typeof useOrderWorkspace>;
  variant: 'delivery' | 'management';
  StatusSheet: ComponentType<OrderStatusSheetProps>;
}) {
  const management = variant === 'management';
  const pageTitle = management ? 'طلبات الإدارة' : 'طلبات التوصيل';
  const { userData } = useSession();
  const { navigation } = useScreenProps();
  const statuses = useOrderStatusesQuery();
  const browse = useOrderBrowse(controller.orders, statuses.data);
  const [filtering, setFiltering] = useState(false);
  const [actionsFor, setActionsFor] = useState<Order | null>(null);
  const [selected, setSelected] = useState<Id | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <ScreenContainer backgroundColor={p.background} edges={['top', 'left', 'right']}>
      <FlatList
        data={browse.orders}
        keyExtractor={(order) => String(order.orderId)}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={controller.fetching && !controller.hasMore && !!controller.orders.length}
            onRefresh={() => void controller.refresh()}
            tintColor={p.primary}
            colors={[p.primary]}
          />
        }
        ListHeaderComponent={
          <View>
            <View style={s.header}>
              <View style={s.heading}>
                <Text style={s.greeting}>أهلًا، {userData?.firstName || 'بك'}</Text>
                <Text accessibilityRole="header" style={s.title}>
                  {pageTitle}
                </Text>
              </View>
              <NotificationBell />
              <View style={s.brand} accessible accessibilityLabel="الوسيط الذكي">
                <Image source={Images.brandLogo} style={s.logo} />
                <Text style={s.brandName}>الوسيط الذكي</Text>
              </View>
            </View>
            <Text style={s.subtitle}>
              {management
                ? 'تابع الطلبات وتواصل مع العملاء وحدّث الحالة'
                : 'تابع مهامك وحدّث حالة الطلب بسهولة'}
            </Text>
            <View style={s.summary}>
              {[
                {
                  label: management ? 'إجمالي الطلبات' : 'طلبات مسندة إليك',
                  value: controller.orders.length,
                  icon: 'package-variant-closed' as const,
                },
                { label: 'تحتاج متابعة', value: browse.followUp, icon: 'clock-outline' as const },
              ].map((item) => (
                <View key={item.label} style={s.metric}>
                  <Text style={s.metricLabel}>{item.label}</Text>
                  <View style={s.metricRow}>
                    <Text style={s.number}>
                      {controller.loading || (controller.error && !controller.orders.length)
                        ? '—'
                        : item.value.toLocaleString('ar-EG')}
                    </Text>
                    <Icon name={item.icon} size={27} color={p.primary} />
                  </View>
                </View>
              ))}
            </View>
            <OrderListToolbar
              count={browse.orders.length}
              partial={!controller.complete}
              search={browse.search}
              onSearch={browse.setSearch}
              filterCount={browse.filterCount}
              onFilters={() => setFiltering(true)}
              archive={browse.archive}
              onArchive={browse.setArchive}
              chips={deliveryChips(browse.delivery)}
            />
            {saved && (
              <View style={s.notice}>
                <Text accessibilityLiveRegion="polite" style={s.buttonText}>
                  تم تحديث حالة الطلب.
                </Text>
              </View>
            )}
            {!!controller.error && (
              <View style={s.notice}>
                <Text accessibilityRole="alert" style={s.error}>
                  {controller.orders.length
                    ? 'تعذر تحميل كل الطلبات. المعروض هو ما تم تحميله؛ الأعداد والبحث قد لا يشملان كل الطلبات.'
                    : `تعذر تحميل ${pageTitle}.`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={controller.fetching}
                  onPress={controller.retry}
                  style={s.secondary}
                >
                  <Text style={s.buttonText}>إعادة المحاولة</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <OrderListCard
            order={item}
            mode={browse.modeOf(item)}
            testPrefix={`${variant}-order`}
            onOpen={() => navigation.navigate('OrderDetails', { orderId: item.orderId })}
            onMore={() => {
              setSaved(false);
              setActionsFor(item);
            }}
          />
        )}
        ListEmptyComponent={
          <View style={s.state}>
            {controller.loading || (controller.hasMore && !controller.error) ? (
              <>
                <ActivityIndicator color={p.primary} />
                <Text style={s.hint}>جارٍ تحميل طلباتك…</Text>
              </>
            ) : !controller.error ? (
              <>
                <Icon name="clipboard-check-outline" size={44} color={p.primary} />
                <Text style={[s.sectionTitle, s.center]}>
                  {browse.search
                    ? 'لا توجد نتائج مطابقة'
                    : browse.archive
                      ? 'لا توجد طلبات منتهية في الأرشيف'
                      : controller.orders.length
                        ? 'لا توجد طلبات تحتاج متابعة بهذه الفلاتر'
                        : management
                          ? 'لا توجد طلبات متاحة حاليًا'
                          : 'لا توجد طلبات مسندة إليك حاليًا'}
                </Text>
                {!!(browse.search || browse.filterCount || browse.archive) && (
                  <Pressable accessibilityRole="button" onPress={browse.clear} style={s.pill}>
                    <Text style={s.buttonText}>عرض كل الطلبات</Text>
                  </Pressable>
                )}
              </>
            ) : null}
          </View>
        }
        ListFooterComponent={
          controller.hasMore && !controller.error && browse.orders.length ? (
            <View style={s.state}>
              <ActivityIndicator color={p.primary} />
              <Text style={s.hint}>جارٍ تحميل بقية الطلبات…</Text>
            </View>
          ) : null
        }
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
            setSelected(actionsFor.orderId);
          }}
        />
      )}
      {filtering && (
        <OrderFiltersSheet delivery={browse.delivery} onClose={() => setFiltering(false)} />
      )}
      {selected != null && (
        <StatusSheet
          key={String(selected)}
          orderId={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            setSaved(true);
          }}
        />
      )}
    </ScreenContainer>
  );
}
