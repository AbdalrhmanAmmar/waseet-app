import { Pressable, StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from './CustomText';
import { useUnreadNotificationsQuery } from '@/api/shared/notifications';
import { useSession } from '@/hooks/shared/use-session';
import { useScreenProps } from '@/navigation/use-screen-props';
import { palette as p, typography as t } from '@/theme/tokens';

/** Bell with the unread count; opens the notification list. */
export function NotificationBell() {
  const { userData } = useSession();
  const { navigation } = useScreenProps();
  // Refreshed on focus and once a minute, so a notification read on the web clears here too.
  const unread = useUnreadNotificationsQuery(String(userData?.userId ?? ''), {
    skip: !userData,
    refetchOnMountOrArgChange: 30,
    refetchOnFocus: true,
    pollingInterval: 60000,
    skipPollingIfUnfocused: true,
  });
  const count = unread.data ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `الإشعارات، ${count} غير مقروء` : 'الإشعارات'}
      onPress={() => navigation.navigate('Notifications')}
      hitSlop={6}
      style={({ pressed }) => [s.button, pressed && { opacity: 0.7 }]}
      testID="notification-bell"
    >
      <Icon name={count ? 'bell-ring-outline' : 'bell-outline'} size={23} color={p.deep} />
      {count > 0 && (
        <View style={s.badge}>
          <Text style={s.count}>{count > 99 ? '99+' : count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.surface,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: p.danger,
    borderWidth: 2,
    borderColor: '#fff',
  },
  count: { color: '#fff', fontFamily: t.bold, fontSize: 10, lineHeight: 14 },
});
