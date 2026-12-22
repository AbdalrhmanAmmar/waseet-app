import { useMemo } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { CustomText as Text, HeaderComponent, ScreenContainer } from '@/components/shared';
import { AsyncState } from '@/components/shared/AsyncState';
import { Button } from '@/components/shared/ui';
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationFeedInfiniteQuery,
  useUnreadNotificationsQuery,
} from '@/api/shared/notifications';
import {
  notificationOrderId,
  notificationTime,
  presentNotification,
  type AppNotification,
  type NotificationKind,
  type NotificationTone,
} from '@/domain/notifications';
import { useSession } from '@/hooks/shared/use-session';
import type { ScreenProps } from '@/navigation/use-screen-props';
import { palette as p, typography as t } from '@/theme/tokens';

type IconName = keyof typeof Icon.glyphMap;
const TONES: Record<NotificationTone, [string, string]> = {
  danger: ['#FCECEC', '#B83D3D'],
  warning: ['#FFF3DD', '#86551D'],
  info: ['#ECF3FE', '#285C94'],
  return: ['#F3ECFA', '#6B4A96'],
  success: ['#EAF6EF', '#147D64'],
  primary: ['#EDF6F1', '#147D64'],
};
const ICONS: Record<NotificationKind, IconName> = {
  olivery: 'truck-fast-outline',
  order: 'package-variant-closed',
  withdrawal: 'cash-multiple',
  user: 'account-outline',
  issue: 'alert-circle-outline',
  general: 'bell-outline',
};

export default function Notifications({ navigation }: ScreenProps) {
  const { userData } = useSession();
  const key = String(userData?.userId ?? '');
  const feed = useNotificationFeedInfiniteQuery(key, {
    skip: !userData,
    refetchOnMountOrArgChange: true,
  });
  const unread = useUnreadNotificationsQuery(key, {
    skip: !userData,
    refetchOnMountOrArgChange: true,
  });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAll, markingAll] = useMarkAllNotificationsReadMutation();
  const items = useMemo(
    () => [
      ...new Map(
        (feed.data?.pages.flatMap((page) => page.items) ?? []).map((item) => [item.id, item]),
      ).values(),
    ],
    [feed.data],
  );
  const unreadCount = unread.data ?? items.filter((item) => !item.isRead).length;
  const open = (item: AppNotification) => {
    // Reading is best-effort; opening the order must not wait for it.
    if (!item.isRead) void markRead(item.id);
    const orderId = notificationOrderId(item);
    if (orderId != null) navigation.navigate('OrderDetails', { orderId });
  };
  const refresh = () => {
    void feed.refetch();
    void unread.refetch();
  };
  return (
    <ScreenContainer>
      <HeaderComponent title="الإشعارات" />
      <AsyncState
        loading={feed.isLoading}
        error={feed.error && !items.length ? feed.error : undefined}
        onRetry={refresh}
      />
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={s.list}
        refreshControl={
          <RefreshControl
            refreshing={feed.isFetching && !feed.isLoading && !feed.isFetchingNextPage}
            onRefresh={refresh}
            tintColor={p.primary}
          />
        }
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetching) void feed.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          items.length ? (
            <View style={s.summary}>
              <Text style={s.caption} testID="notifications-unread">
                {unreadCount ? `${unreadCount} غير مقروء` : 'كل الإشعارات مقروءة'}
              </Text>
              {unreadCount > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تعليم كل الإشعارات كمقروءة"
                  disabled={markingAll.isLoading}
                  onPress={() => void markAll()}
                  style={({ pressed }) => [s.markAll, pressed && { opacity: 0.7 }]}
                >
                  <Icon name="check-all" size={18} color={p.primary} />
                  <Text style={s.link}>تعليم الكل كمقروء</Text>
                </Pressable>
              )}
            </View>
          ) : null
        }
        ListEmptyComponent={
          !feed.isLoading && !feed.error ? (
            <View style={s.empty}>
              <Icon name="bell-outline" size={42} color={p.primary} />
              <Text style={s.title}>لا توجد إشعارات حاليًا</Text>
              <Text style={[s.caption, { textAlign: 'center' }]}>
                ستظهر هنا تحديثات طلباتك وحسابك أولًا بأول.
              </Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          feed.hasNextPage ? (
            <Button
              title="تحميل إشعارات أقدم"
              secondary
              loading={feed.isFetchingNextPage}
              onPress={() => void feed.fetchNextPage()}
            />
          ) : null
        }
        renderItem={({ item }) => {
          const view = presentNotification(item);
          const [tint, color] = TONES[view.tone];
          const time = notificationTime(item.createdAt);
          const opensOrder = notificationOrderId(item) != null;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.isRead ? '' : 'غير مقروء: '}${view.subject}. ${view.detail}`}
              accessibilityHint={opensOrder ? 'يفتح تفاصيل الطلب' : undefined}
              testID={`notification-${item.id}`}
              onPress={() => open(item)}
              style={({ pressed }) => [
                s.card,
                !item.isRead && s.unread,
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[s.icon, { backgroundColor: tint }]}>
                <Icon name={ICONS[view.kind]} size={22} color={color} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={s.top}>
                  <Text
                    style={[s.subject, !item.isRead && { fontFamily: t.bold }]}
                    numberOfLines={2}
                  >
                    {view.subject}
                  </Text>
                  {!item.isRead && <View style={s.dot} />}
                </View>
                {!!view.status && (
                  <View style={[s.chip, { backgroundColor: tint }]}>
                    <Text style={{ color, fontSize: 12, lineHeight: 20 }}>{view.status}</Text>
                  </View>
                )}
                <Text style={s.detail} numberOfLines={3}>
                  {view.detail}
                </Text>
                <View style={s.top}>
                  {!!time && <Text style={s.caption}>{time}</Text>}
                  {opensOrder && (
                    <View style={s.go}>
                      <Text style={s.link}>عرض الطلب</Text>
                      <Icon name="chevron-left" size={18} color={p.primary} />
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </ScreenContainer>
  );
}

const s = StyleSheet.create({
  list: {
    padding: 16,
    gap: 10,
    paddingBottom: 32,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  summary: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  markAll: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, minHeight: 44 },
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.surface,
  },
  unread: { backgroundColor: '#F4FAF6', borderColor: '#CFE6DA' },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  top: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  subject: {
    flex: 1,
    fontFamily: t.medium,
    fontSize: 15,
    lineHeight: 24,
    color: p.deep,
    textAlign: 'right',
  },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: p.primary },
  chip: { alignSelf: 'flex-end', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 2 },
  detail: { fontSize: 13, lineHeight: 22, color: p.ink, textAlign: 'right' },
  caption: { fontSize: 12, lineHeight: 21, color: p.muted, textAlign: 'right' },
  link: { fontFamily: t.bold, fontSize: 13, color: p.primary },
  go: { flexDirection: 'row-reverse', alignItems: 'center' },
  title: { fontFamily: t.bold, fontSize: 17, lineHeight: 27, color: p.deep },
  empty: { paddingVertical: 48, gap: 10, alignItems: 'center' },
});
