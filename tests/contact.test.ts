import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTACT_ITEMS,
  SUPPORT_PHONE,
  SUPPORT_PHONE_DISPLAY,
  supportWhatsAppUrl,
} from '../src/config/contact';

test('one Jordanian support number serves WhatsApp and calls everywhere', () => {
  assert.equal(SUPPORT_PHONE, '+962799846924');
  // What people read is the same number, only spaced.
  assert.equal(SUPPORT_PHONE_DISPLAY.replace(/\s/g, ''), SUPPORT_PHONE);
  const byId = Object.fromEntries(CONTACT_ITEMS.map((item) => [item.id, item]));
  assert.equal(byId.whatsapp.url, 'https://wa.me/962799846924');
  assert.equal(byId.phone.url, 'tel:+962799846924');
  for (const item of CONTACT_ITEMS) assert.equal(item.subtitle, SUPPORT_PHONE_DISPLAY);
});

test('the WhatsApp link can open with a ready-made message', () => {
  assert.equal(supportWhatsAppUrl(), 'https://wa.me/962799846924');
  assert.equal(supportWhatsAppUrl('   '), 'https://wa.me/962799846924');
  const url = new URL(supportWhatsAppUrl(' أحتاج مساعدة في التسجيل '));
  assert.equal(url.origin + url.pathname, 'https://wa.me/962799846924');
  assert.equal(url.searchParams.get('text'), 'أحتاج مساعدة في التسجيل');
});
