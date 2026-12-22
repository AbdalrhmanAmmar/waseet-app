// The one support number, used for WhatsApp and calls everywhere in the app.
export const SUPPORT_PHONE = '+962799846924';
export const SUPPORT_PHONE_DISPLAY = '+962 7 9984 6924';
const WHATSAPP_URL = `https://wa.me/${SUPPORT_PHONE.slice(1)}`;
/** WhatsApp chat with support, optionally opening with a ready-made message. */
export const supportWhatsAppUrl = (message?: string) =>
  message?.trim() ? `${WHATSAPP_URL}?text=${encodeURIComponent(message.trim())}` : WHATSAPP_URL;

export const CONTACT_ITEMS = [
  {
    id: 'whatsapp',
    label: 'واتساب',
    subtitle: SUPPORT_PHONE_DISPLAY,
    icon: 'whatsapp',
    iconBg: '#E7F8F0',
    iconColor: '#25D366',
    url: WHATSAPP_URL,
  },
  {
    id: 'phone',
    label: 'اتصل بنا',
    subtitle: SUPPORT_PHONE_DISPLAY,
    icon: 'phone-outline',
    iconBg: '#EDF6F1',
    iconColor: '#E8703A',
    url: `tel:${SUPPORT_PHONE}`,
  },
];
