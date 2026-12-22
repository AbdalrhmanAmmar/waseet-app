// iPhone: Firebase exchanges the APNs token for an FCM registration token, which is what the
// backend sends to. The Firebase native module only exists in a real build (not in Expo Go),
// so it is loaded lazily and every call degrades to "no token".
import type { PushData } from './push-token';
export type { PushData } from './push-token';

type Messaging = typeof import('@react-native-firebase/messaging');
function firebase(): { lib: Messaging; messaging: ReturnType<Messaging['getMessaging']> } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lib = require('@react-native-firebase/messaging') as Messaging;
    return { lib, messaging: lib.getMessaging() };
  } catch {
    return null;
  }
}

export async function fcmToken(): Promise<string | null> {
  const fb = firebase();
  if (!fb) return null;
  try {
    // Registration with APNs is automatic; this only waits for it.
    await fb.lib.registerDeviceForRemoteMessages(fb.messaging);
    const token = await fb.lib.getToken(fb.messaging);
    return token || null;
  } catch {
    // Simulator, missing APNs entitlement, or no network yet.
    return null;
  }
}

export async function onFcmTokenRefresh(listener: (token: string) => void): Promise<() => void> {
  const fb = firebase();
  if (!fb) return () => {};
  try {
    return fb.lib.onTokenRefresh(fb.messaging, (token) => {
      if (token) listener(token);
    });
  } catch {
    return () => {};
  }
}

/** A push arrived while the app is open. */
export async function onFirebaseMessage(listener: () => void): Promise<() => void> {
  const fb = firebase();
  if (!fb) return () => {};
  try {
    return fb.lib.onMessage(fb.messaging, () => listener());
  } catch {
    return () => {};
  }
}

/** The user tapped a push, with the app in the background or closed. */
export async function onFirebaseOpened(listener: (data: PushData) => void): Promise<() => void> {
  const fb = firebase();
  if (!fb) return () => {};
  try {
    const unsubscribe = fb.lib.onNotificationOpenedApp(fb.messaging, (message) =>
      listener(message?.data ?? {}),
    );
    const initial = await fb.lib.getInitialNotification(fb.messaging);
    if (initial) listener(initial.data ?? {});
    return unsubscribe;
  } catch {
    return () => {};
  }
}
