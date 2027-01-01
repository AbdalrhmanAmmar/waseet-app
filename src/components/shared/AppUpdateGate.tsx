import { useState } from 'react';
import { Image, Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import Text from './CustomText';
import { Button } from './ui';
import Images from '@/theme/images';
import { useAppVersionPolicyQuery } from '@/api/shared/app-version';
import { updateDecision, type Platform as AppPlatform } from '@/domain/app-version';
import { palette as p, typography as t } from '@/theme/tokens';

const platform = Platform.OS as AppPlatform;
const installed = Constants.expoConfig?.version ?? '';

/**
 * Asks for an update: blocking below the minimum version the server allows, dismissible when a
 * newer version is published. Checked at launch and whenever the app returns to the foreground.
 */
export function AppUpdateGate() {
  const policy = useAppVersionPolicyQuery(
    { platform, version: installed },
    {
      skip: platform === 'web' || !installed,
      refetchOnFocus: true,
      refetchOnReconnect: true,
    },
  );
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [error, setError] = useState('');
  const decision = policy.currentData
    ? updateDecision(installed, policy.currentData, platform)
    : ({ kind: 'none' } as const);
  if (decision.kind === 'none' || (decision.kind === 'available' && dismissed === decision.target))
    return null;
  const required = decision.kind === 'required';
  const store = platform === 'ios' ? 'App Store' : 'Google Play';
  return (
    <Modal
      transparent
      visible
      animationType="fade"
      // A required update cannot be dismissed, not even with Android's back button.
      onRequestClose={required ? () => {} : () => setDismissed(decision.target)}
    >
      <View style={s.overlay}>
        <View accessibilityViewIsModal testID="app-update" style={s.dialog}>
          <Image source={Images.brandLogo} style={s.logo} accessibilityIgnoresInvertColors />
          <Text accessibilityRole="header" style={s.title}>
            {required ? 'يتوفر تحديث مطلوب' : 'يتوفر تحديث جديد'}
          </Text>
          <Text style={s.body}>
            {decision.message ??
              (required
                ? 'هذه النسخة من الوسيط الذكي لم تعد مدعومة. حدّث التطبيق للمتابعة؛ بياناتك وطلباتك محفوظة.'
                : 'نسخة أحدث من الوسيط الذكي متاحة الآن، فيها تحسينات وإصلاحات.')}
          </Text>
          {required && !!decision.message && <Text style={s.note}>بياناتك وطلباتك محفوظة.</Text>}
          <Button
            title={`التحديث من ${store}`}
            icon="download"
            onPress={() => {
              setError('');
              Linking.openURL(decision.storeUrl).catch(() =>
                setError(`تعذر فتح ${store}. افتحه وابحث عن «الوسيط الذكي».`),
              );
            }}
          />
          {!required && (
            <Button title="لاحقًا" secondary onPress={() => setDismissed(decision.target)} />
          )}
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <Text style={s.version}>
            النسخة الحالية {`\u200E${decision.current}`}
            {decision.target
              ? ` · ${required ? 'المطلوبة' : 'الأحدث'} \u200E${decision.target}`
              : ''}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#0E2A22B3',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#fff',
    borderRadius: 26,
    padding: 22,
    gap: 12,
    alignItems: 'stretch',
  },
  logo: { width: 72, height: 72, alignSelf: 'center' },
  title: { fontFamily: t.bold, fontSize: 20, lineHeight: 30, color: p.deep, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 25, color: p.muted, textAlign: 'center' },
  note: { fontSize: 13, lineHeight: 22, color: p.muted, textAlign: 'center' },
  error: { color: p.danger, fontSize: 13, textAlign: 'center' },
  version: { fontSize: 12, color: p.muted, textAlign: 'center' },
});
