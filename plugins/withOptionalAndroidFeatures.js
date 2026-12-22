const { withAndroidManifest } = require('expo/config-plugins');

// Explicit declarations prevent Play from inferring mandatory hardware from
// portrait orientation or Wi-Fi permissions contributed by native libraries.
module.exports = function withOptionalAndroidFeatures(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const features = (manifest['uses-feature'] ??= []);
    for (const name of ['android.hardware.screen.portrait', 'android.hardware.wifi']) {
      const matches = features.filter((feature) => feature.$?.['android:name'] === name);
      if (!matches.length) {
        const feature = { $: { 'android:name': name } };
        features.push(feature);
        matches.push(feature);
      }
      for (const feature of matches) {
        feature.$['android:required'] = 'false';
        const replacements = new Set(
          (feature.$['tools:replace'] ?? '').split(',').map((value) => value.trim()).filter(Boolean),
        );
        replacements.add('android:required');
        feature.$['tools:replace'] = [...replacements].join(',');
      }
    }
    return config;
  });
};
