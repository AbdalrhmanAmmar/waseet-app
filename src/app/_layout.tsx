import { baseApi } from '@/api/base-api';
import { toastConfig } from '@/components/shared/CustomToast';
import { AppUpdateGate } from '@/components/shared/AppUpdateGate';
import { useSession } from '@/hooks/shared/use-session';
import '@/locales';
import { clearScreenData } from '@/navigation/use-screen-props';
import { rolePaths } from '@/auth/roles';
import { notificationOrderId } from '@/domain/notifications';
import { observeNotifications, registerDevice } from '@/services/notifications';
import { store } from '@/store';
import { bootstrapSession, GetUserProfile } from '@/store/slices/auth';
import NetInfo from '@react-native-community/netinfo';
import { setupListeners } from '@reduxjs/toolkit/query';
import { useFonts } from 'expo-font';
import { router, Stack, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { Provider } from 'react-redux';
void SplashScreen.preventAutoHideAsync();
export { ErrorBoundary } from 'expo-router';
function Navigation() {
  const { ready, userData, restricted } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    'Tajawal-Regular': require('../../assets/fonts/tajawal/Tajawal-Regular.ttf'),
    'Tajawal-Medium': require('../../assets/fonts/tajawal/Tajawal-Medium.ttf'),
    'Tajawal-Bold': require('../../assets/fonts/tajawal/Tajawal-Bold.ttf'),
  });
  useEffect(() => {
    void store.dispatch(bootstrapSession());
  }, []);
  useEffect(() => {
    if (ready && (fontsLoaded || fontError)) void SplashScreen.hideAsync();
  }, [ready, fontsLoaded, fontError]);
  useEffect(() => {
    if (!userData?.userId) {
      clearScreenData();
      return;
    }
    void store.dispatch(GetUserProfile(userData.userId));
  }, [userData?.userId]);
  useEffect(
    () =>
      setupListeners(store.dispatch, (dispatch, actions) => {
        const appState = AppState.addEventListener('change', (state) =>
          dispatch(state === 'active' ? actions.onFocus() : actions.onFocusLost()),
        );
        const network = NetInfo.addEventListener((state) =>
          dispatch(state.isConnected !== false ? actions.onOnline() : actions.onOffline()),
        );
        return () => {
          appState.remove();
          network();
        };
      }),
    [],
  );
  useEffect(() => {
    if (!ready || !userData?.userId || restricted) return;
    let active = true;
    let cleanup = () => {};
    observeNotifications(
      (data) => {
        if (!active) return;
        // A push about an order opens that order; anything else opens the notification list.
        const orderId = notificationOrderId(data);
        const role = store.getState().AuthSlice.userData?.role;
        if (orderId != null && role)
          router.push({
            pathname: `${rolePaths[role]}/order`,
            params: { id: String(orderId) },
          } as Href);
        else router.push('/account/notifications');
      },
      () => store.dispatch(baseApi.util.invalidateTags(['Notifications', 'Orders'])),
    )
      .then((dispose) => {
        if (active) cleanup = dispose;
        else dispose();
      })
      .catch(() => {});
    // Refused permission or a build without Firebase are expected; only a failed call is news.
    registerDevice().catch(() => {
      Toast.show({ type: 'info', text1: 'تعذر تفعيل الإشعارات على الجهاز' });
    });
    return () => {
      active = false;
      cleanup();
    };
  }, [ready, userData?.userId, restricted]);
  if (!ready || (!fontsLoaded && !fontError)) return null;
  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!userData}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={!!userData && restricted}>
          <Stack.Screen name="account-status" />
        </Stack.Protected>
        <Stack.Protected guard={!!userData && !restricted}>
          <Stack.Screen name="(protected)" />
        </Stack.Protected>
      </Stack>
      <AppUpdateGate />
      <Toast config={toastConfig} />
    </>
  );
}
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Provider store={store}>
          <Navigation />
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
