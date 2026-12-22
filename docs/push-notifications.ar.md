# الإشعارات: داخل التطبيق و Push

## داخل التطبيق

- صفحة «الإشعارات» مربوطة بالخادم: `GET notifications` (صفحات)، `GET notifications/unread-count`، `PUT notifications/{id}/read`، `PUT notifications/read-all`.
- جرس بعدّاد غير المقروء في رأس الرئيسية وفي رأس طلبات الإدارة والمندوب؛ يتحدث عند العودة للتطبيق وكل دقيقة.
- الضغط على إشعار يعلّمه كمقروء، وإن كان عن طلب (`entityType = Order`) يفتح الطلب.
- المنطق في `src/domain/notifications.ts`، والواجهة في `src/screens/shared/Notifications`.

## Push (تصل والتطبيق مغلق)

الخادم يرسل عبر Firebase Cloud Messaging إلى توكن الجهاز المسجّل. عرض الإشعار والتطبيق في الخلفية أو مغلق يقوم به النظام نفسه؛ التطبيق يسجّل الجهاز ويتعامل مع الضغط.

- التسجيل: بعد الدخول، `POST notifications/push/register-device` بالحقول `token` (توكن FCM)، `platform` (`ios`/`android`)، `deviceId` (ثابت لكل تثبيت)، `appVersion`.
- عند تسجيل الخروج: `POST notifications/push/unregister-device` بنفس الحقول، بتوكن الجلسة السابقة.
- تجديد التوكن من Firebase يعيد التسجيل تلقائيًا.
- الضغط على الإشعار: يفتح الطلب إن حمل `orderId` أو `entityType=Order` + `entityId`، وإلا يفتح صفحة الإشعارات.
- والتطبيق مفتوح: يظهر الإشعار كبانر (`firebase.json` و`setNotificationHandler`) وتتحدث القائمة والعدّاد.

### iPhone

- توكن FCM يأتي من `@react-native-firebase/messaging` (الإصدار 26.4.2، وضع CocoaPods، إطارات ثابتة) في `src/services/push-token.ios.ts`. expo-notifications وحده يعطي توكن APNs فقط.
- `GoogleService-Info.plist` في جذر المشروع (أو عبر متغير EAS `GOOGLE_SERVICES_INFO_PLIST`)، ويضاف للبناء عبر `plugins/withFirebaseMessaging.js`.
- صلاحية `aps-environment` ووضع الخلفية `remote-notification` يضافان تلقائيًا.
- مطلوب في Firebase Console: رفع مفتاح APNs (`.p8`) مع Key ID و Team ID. بدونه يتسجل الجهاز ولا يصل شيء. الملف `.p8` سري ولا يوضع في المشروع.

### Android

- Firebase مستبعد من ربط أندرويد (`expo.autolinking.android.exclude` في package.json) إلى أن يتوفر `google-services.json`، حتى لا ينكسر بناء أندرويد.
- عند وصول الملف: ضعه في المشروع، عرّف `GOOGLE_SERVICES_JSON` (أو `android.googleServicesFile`)، واحذف الاستبعاد من package.json. التوكن على أندرويد يأتي من expo-notifications وهو توكن FCM مباشرة.

## قيود التجربة

- لا تعمل في Expo Go ولا على الويب (يُتجاهل التسجيل بهدوء). تحتاج بناءً حقيقيًا.
- محاكي iOS لا يعطي توكن APNs حقيقيًا؛ التجربة على iPhone فعلي.
- البناء المحلي يحتاج Xcode أحدث من 16.3 (مطلب Expo 57 نفسه)؛ البناء عبر EAS.

## خطوات البناء والتجربة

1. `eas build --platform ios --profile preview` (أو production).
2. تثبيت النسخة على iPhone، تسجيل الدخول، الموافقة على الإشعارات.
3. من لوحة الإدارة غيّر حالة طلب يخص الحساب، والتطبيق مغلق: يجب أن يصل الإشعار.
