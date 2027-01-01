const path = require('path');
const { withPlugins } = require('expo/config-plugins');

// Firebase Cloud Messaging through @react-native-firebase.
//
// The library's own config plugin configures both platforms at once. This wrapper applies its
// iOS half only: on iPhone the FCM token comes from the Firebase SDK. Android gets its FCM token
// from expo-notifications, and the Firebase libraries stay out of the Android build
// (`expo.autolinking.android.exclude` in package.json), so two FCM services never compete for
// the same messages. Expo's own `android.googleServicesFile` handling registers the app.
const firebasePlugin = (platform) =>
  require(
    path.join(
      path.dirname(require.resolve('@react-native-firebase/app/package.json')),
      'plugin/build',
      platform,
    ),
  );

module.exports = function withFirebaseMessaging(config) {
  const plugins = [];
  if (config.ios?.googleServicesFile) {
    const ios = firebasePlugin('ios');
    plugins.push(
      ios.withFirebaseAppDelegate,
      ios.withIosGoogleServicesFile,
      // CocoaPods resolution works with static frameworks and does not need Xcode 26 (SPM does).
      [ios.withIosDisableSPM, { ios: { disableSPM: true } }],
    );
  }
  return withPlugins(config, plugins);
};
