const path = require('path');
const { withPlugins } = require('expo/config-plugins');

// Firebase Cloud Messaging through @react-native-firebase.
//
// The library's own config plugin configures both platforms at once and fails the Android
// prebuild when `android.googleServicesFile` is missing. This wrapper applies its iOS half
// always and its Android half only once a google-services.json is configured, so adding
// Firebase for iPhone cannot break Android builds that have no Firebase file yet.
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
  if (config.android?.googleServicesFile) {
    const android = firebasePlugin('android');
    plugins.push(
      android.withBuildscriptDependency,
      android.withApplyGoogleServicesPlugin,
      android.withCopyAndroidGoogleServices,
    );
  }
  return withPlugins(config, plugins);
};
