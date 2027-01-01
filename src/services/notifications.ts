import { client } from '@/api/client';
import { pushPayload } from '@/domain/notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  fcmToken,
  onFcmTokenRefresh,
  onFirebaseMessage,
  onFirebaseOpened,
  type PushData,
} from './push-token';

// Push delivery: the device registers its FCM token with the backend, which sends through
// Firebase. A visible notification is shown by iOS/Android themselves when the app is in the
// background or closed; this module only registers the device and reacts to taps.
const REGISTER_PATH = 'notifications/push/register-device';
const UNREGISTER_PATH = 'notifications/push/unregister-device';
const DEVICE_KEY = 'waseet.push.device-id';
const REGISTRATION_KEY = 'waseet.push.registration';
type Registration = { token: string; platform: string; deviceId: string; appVersion: string };

/** Native push needs a real build: not the web, and not Expo Go. */
export const pushSupported = () =>
  Platform.OS !== 'web' && Constants.executionEnvironment !== 'storeClient';

async function loadDeviceId() {
  const saved = await AsyncStorage.getItem(DEVICE_KEY);
  if (saved) return saved;
  // A stable per-install id so the backend can replace this device's token, not add another.
  const created = `${Platform.OS}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  await AsyncStorage.setItem(DEVICE_KEY, created);
  return created;
}
// One read per app run: two registrations at once (sign-in and a token refresh, or a remount)
// used to create two different ids on a fresh install, so the server kept two rows for one device
// and sent every push twice.
let deviceIdOnce: Promise<string> | null = null;
function deviceId() {
  deviceIdOnce ??= loadDeviceId().catch((error: unknown) => {
    deviceIdOnce = null;
    throw error;
  });
  return deviceIdOnce;
}

export function registrationBody(token: string, id: string): Registration {
  return {
    token,
    platform: Platform.OS,
    deviceId: id,
    appVersion: Constants.expoConfig?.version ?? '',
  };
}

// Android reports the token it just handed out as a "new token" too, so the same registration
// arrives twice at sign-in; it is sent once per session. Signing out clears it.
let sent: { key: string; request: Promise<void> } | null = null;
async function send(token: string) {
  const body = registrationBody(token, await deviceId());
  const key = JSON.stringify(body);
  if (sent?.key === key) return sent.request;
  const request = (async () => {
    await client.post(REGISTER_PATH, body);
    await AsyncStorage.setItem(REGISTRATION_KEY, key);
  })();
  sent = { key, request };
  request.catch(() => {
    if (sent?.request === request) sent = null;
  });
  return request;
}

/**
 * Asks for permission, then registers this device with the backend.
 * Returns why nothing was registered, so the caller can stay silent for expected cases.
 */
export async function registerDevice(): Promise<
  'registered' | 'unsupported' | 'denied' | 'no-token'
> {
  if (!pushSupported()) return 'unsupported';
  const notifications = await import('expo-notifications');
  // Android 13+ only shows the permission prompt once a channel exists.
  if (Platform.OS === 'android')
    await notifications.setNotificationChannelAsync('orders', {
      name: 'الطلبات',
      importance: notifications.AndroidImportance.HIGH,
    });
  const permission = await notifications.requestPermissionsAsync();
  if (permission.status !== 'granted') return 'denied';
  const token = await fcmToken();
  if (!token) return 'no-token';
  await send(token);
  return 'registered';
}

/**
 * Stops pushes to this device for the account that just signed out. The session is already
 * cleared by then, so the previous bearer token is passed in explicitly.
 */
export async function unregisterDevice(bearer: string | null | undefined) {
  sent = null;
  if (!pushSupported()) return;
  const saved = await AsyncStorage.getItem(REGISTRATION_KEY);
  if (!saved) return;
  await AsyncStorage.removeItem(REGISTRATION_KEY);
  if (!bearer) return;
  try {
    await client.post(UNREGISTER_PATH, JSON.parse(saved) as Registration, {
      headers: { Authorization: `Bearer ${bearer}` },
    });
  } catch {
    // Offline at sign-out: the backend replaces the token on the next registration.
  }
}

export async function observeNotifications(
  onOpen: (data: PushData) => void,
  onReceive: () => void,
): Promise<() => void> {
  if (!pushSupported()) return () => {};
  const notifications = await import('expo-notifications');
  notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  // A tap can be reported by both expo-notifications and Firebase: act on it once.
  let lastOpen = 0;
  const open = (data: PushData) => {
    const now = Date.now();
    if (now - lastOpen < 1500) return;
    lastOpen = now;
    onOpen(data);
  };
  const opened = notifications.addNotificationResponseReceivedListener((response) => {
    open(pushPayload(response));
    void notifications.clearLastNotificationResponseAsync();
  });
  const received = notifications.addNotificationReceivedListener(onReceive);
  const initial = await notifications.getLastNotificationResponseAsync();
  if (initial) {
    open(pushPayload(initial));
    await notifications.clearLastNotificationResponseAsync();
  }
  const [stopMessages, stopOpened, stopRefresh] = await Promise.all([
    onFirebaseMessage(onReceive),
    onFirebaseOpened(open),
    // Firebase rotates tokens; keep the backend pointed at the current one.
    onFcmTokenRefresh((token) => void send(token).catch(() => {})),
  ]);
  return () => {
    opened.remove();
    received.remove();
    stopMessages();
    stopOpened();
    stopRefresh();
  };
}
