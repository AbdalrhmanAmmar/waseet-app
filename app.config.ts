import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';
// Firebase config of the iOS app (bundle app.waseet.com). EAS may supply it as a file variable.
const iosGoogleServices =
  process.env.GOOGLE_SERVICES_INFO_PLIST ??
  (existsSync('./GoogleService-Info.plist') ? './GoogleService-Info.plist' : undefined);
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'الوسيط الذكي',
  slug: config.slug ?? 'waseet',
  plugins: [
    ...(config.plugins ?? []).map((plugin) =>
      // Lets iOS wake the app for data pushes; visible notifications arrive without it.
      plugin === 'expo-notifications'
        ? (['expo-notifications', { enableBackgroundRemoteNotifications: true }] as [
            string,
            object,
          ])
        : plugin,
    ),
    'expo-video',
    './plugins/withOptionalAndroidFeatures',
    // The Firebase iOS SDK is linked as static frameworks (CocoaPods mode).
    ['expo-build-properties', { ios: { useFrameworks: 'static' } }],
    // iOS always; Android only once a google-services.json is configured.
    './plugins/withFirebaseMessaging',
  ],
  ios: {
    ...config.ios,
    ...(iosGoogleServices ? { googleServicesFile: iosGoogleServices } : {}),
  },
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  extra: {
    ...config.extra,
    ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
      ? { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } }
      : {}),
  },
});
