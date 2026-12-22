// The device's Firebase Cloud Messaging token and Firebase-side events.
// This is the default (Android, web); `push-token.ios.ts` is bundled on iPhone instead,
// where the FCM token comes from the Firebase SDK rather than from expo-notifications.
export type PushData = Record<string, unknown>;

/** Android: the native device token is already an FCM token once google-services.json is built in. */
export async function fcmToken(): Promise<string | null> {
  try {
    const notifications = await import('expo-notifications');
    const token = await notifications.getDevicePushTokenAsync();
    return typeof token.data === 'string' && token.data ? token.data : null;
  } catch {
    // No Firebase configuration in this build: nothing to register.
    return null;
  }
}

export async function onFcmTokenRefresh(listener: (token: string) => void): Promise<() => void> {
  try {
    const notifications = await import('expo-notifications');
    const subscription = notifications.addPushTokenListener((token) => {
      if (typeof token.data === 'string' && token.data) listener(token.data);
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

// expo-notifications already reports received and opened notifications on Android.
export async function onFirebaseMessage(_listener: () => void): Promise<() => void> {
  return () => {};
}
export async function onFirebaseOpened(_listener: (data: PushData) => void): Promise<() => void> {
  return () => {};
}
