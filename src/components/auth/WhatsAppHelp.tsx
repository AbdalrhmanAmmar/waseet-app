import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import Text from '@/components/shared/CustomText';
import { SUPPORT_PHONE_DISPLAY, supportWhatsAppUrl } from '@/config/contact';
import { palette as p, typography as t } from '@/theme/tokens';

const WHATSAPP_GREEN = '#1FAF5A';
const MESSAGE = 'مرحبًا، أحتاج مساعدة في إنشاء حساب في تطبيق الوسيط الذكي.';

/** Opens a WhatsApp chat with support, for people who cannot finish signing up. */
export function useWhatsAppHelp() {
  const [error, setError] = useState('');
  const open = async () => {
    setError('');
    try {
      await Linking.openURL(supportWhatsAppUrl(MESSAGE));
    } catch {
      setError(`تعذر فتح واتساب. راسلنا على الرقم ${SUPPORT_PHONE_DISPLAY}.`);
    }
  };
  return { open, error };
}

/** Round WhatsApp button for the screen header: always within reach while filling the form. */
export function WhatsAppHelpIcon({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="مساعدة عبر واتساب"
      accessibilityHint="يفتح محادثة واتساب مع فريق الدعم"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [s.icon, pressed && { opacity: 0.75 }]}
    >
      <Icon name="whatsapp" size={24} color="#fff" />
    </Pressable>
  );
}

/** The same help as a full row with wording, shown under the form. */
export function WhatsAppHelpRow({ onPress, error }: { onPress: () => void; error?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="لم تستطع التسجيل؟ راسلنا على واتساب"
        onPress={onPress}
        testID="signup-whatsapp-help"
        style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}
      >
        <View style={s.badge}>
          <Icon name="whatsapp" size={22} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>لم تستطع التسجيل؟</Text>
          <Text style={s.caption}>راسلنا على واتساب وسنساعدك في إنشاء حسابك.</Text>
        </View>
        <Icon name="chevron-left" size={22} color={WHATSAPP_GREEN} />
      </Pressable>
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WHATSAPP_GREEN,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#CDEBD9',
    backgroundColor: '#F1FAF4',
  },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: WHATSAPP_GREEN,
  },
  title: { fontFamily: t.bold, fontSize: 14, lineHeight: 23, color: p.deep, textAlign: 'right' },
  caption: { fontSize: 12, lineHeight: 20, color: p.muted, textAlign: 'right' },
  error: { fontSize: 12, lineHeight: 20, color: p.danger, textAlign: 'right' },
});
