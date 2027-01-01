import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';
// Firebase config of the iOS app (bundle app.waseet.com). EAS may supply it as a file variable.
const iosGoogleServices =
  process.env.GOOGLE_SERVICES_INFO_PLIST ??
  (existsSync('./GoogleService-Info.plist') ? './GoogleService-Info.plist' : undefined);
// Firebase config of the Android app (package app.waseet.com, same Firebase project).
const androidGoogleServices =
  process.env.GOOGLE_SERVICES_JSON ??
  (existsSync('./google-services.json') ? './google-services.json' : undefined);
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'الوسيط الذكي',
  slug: config.slug ?? 'waseet',
  plugins: [
    ...(config.plugins ?? []).map((plugin) =>
      plugin === 'expo-notifications'
        ? ([
            'expo-notifications',
            {
              // Lets iOS wake the app for data pushes; visible notifications arrive without it.
              enableBackgroundRemoteNotifications: true,
              // Android: the status-bar icon (white shape on transparency) and its tint.
              icon: './assets/images/android-icon-monochrome.png',
              color: '#147D64',
              // Android: pushes that name no channel go to «الطلبات» (high importance, heads-up)
              // instead of a generic "Miscellaneous" channel.
              defaultChannel: 'orders',
            },
          ] as [string, object])
        : plugin,
    ),
    'expo-video',
    './plugins/withOptionalAndroidFeatures',
    // The Firebase iOS SDK is linked as static frameworks (CocoaPods mode).
    ['expo-build-properties', { ios: { useFrameworks: 'static' } }],
    // Firebase's native SDK is for iPhone only; Android receives through expo-notifications.
    './plugins/withFirebaseMessaging',
  ],
  ios: {
    ...config.ios,
    ...(iosGoogleServices ? { googleServicesFile: iosGoogleServices } : {}),
  },
  android: {
    ...config.android,
    // Registers the app with FCM; Expo's prebuild adds the Google Services Gradle plugin.
    ...(androidGoogleServices ? { googleServicesFile: androidGoogleServices } : {}),
  },
  extra: {
    ...config.extra,
    ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
      ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
      : {}),
  },
});
