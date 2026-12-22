import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { Feather } from "@expo/vector-icons";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useMemo } from "react";
import { Image, Platform, View } from "react-native";
import { Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { pageFrame, useWideLayout } from "@/hooks/useWideLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PushNotificationManager } from "@/components/PushNotificationManager";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { I18nProvider } from "@/context/I18nContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import { MapPreferenceProvider } from "@/context/MapPreferenceContext";
import { isPassengerRole, isStaffRole, normalizeRole } from "@/constants/roles";
import { PrivacyConsentBanner } from "@/components/PrivacyConsentBanner";
import { ReleaseNotice } from "@/components/ReleaseNotice";
import { GlobalAlert } from "@/components/GlobalAlert";
import { useWebInputStyles } from "@/components/web/useWebInputStyles";
// Registers the background location task before any screen mounts.
import "@/services/driverLocation";
import { FINANCE_ENABLED } from "@/constants/features";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

// Screens in the (auth) group that only make sense for a signed-in account.
const SIGNED_IN_SETUP = ["verification-progress", "driver-kyc", "payment-registration", "create-profile", "verify-email"];

function RootLayoutNav() {
  const { isAuthenticated, isLoading, isAccountReady, accountError, refreshAccount, logout, user } = useAuth();
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (isLoading || (isAuthenticated && !isAccountReady)) return;
    if (segments[0] === "info" || (isAuthenticated && segments[0] === "notifications")) return;

    // Staff accounts aren't routed anywhere; the render below shows the web-panel notice.
    if (isAuthenticated && isStaffRole(user?.role)) return;
  if (segments[0] !== "info" && segments[0] !== "notifications" && isAuthenticated && user?.role !== "driver" && user?.isVerified === true && user?.isActive === false) return;

    const inAuthGroup = segments[0] === "(auth)";
    const isPublicInformation =
      ["info", "system"].includes(segments[0]) ||
      segments[0] === "+not-found";
    // "Get a ride" opens the map without an account: guests plan a trip and see prices there,
    // and sign up when they tap Request. Every other passenger screen needs an account.
    const isGuestHome = segments[0] === "(passenger)" && (segments.length === 1 || segments[1] === "index");
    const isPassenger = isPassengerRole(user?.role);

    // No phone code any more: a MoMo payment from the registered number proves the phone.
    const needsDriverReview = isAuthenticated && user?.role === "driver" &&
      (user.isActive !== true || user.registrationPaid !== true || user.registrationStatus !== "approved" || user.kycLevel !== "full");

    if (!isAuthenticated && !inAuthGroup && !isPublicInformation && !isGuestHome) {
      router.replace("/(auth)/welcome" as any);
    } else if (!isAuthenticated && inAuthGroup && SIGNED_IN_SETUP.includes(segments[1])) {
      // Signed out (or session ended) on a setup screen: these need an account, so go to sign in.
      if (router.canDismiss()) router.dismissAll();
      router.replace("/(auth)/login" as any);
    } else if (isAuthenticated) {
      if (needsDriverReview) {
        const allowed = (segments[0] === "(auth)" && ["verification-progress", "confirm-phone", "otp", "verify-email", "driver-kyc", "payment-registration"].includes(segments[1])) ||
          (segments[0] === "(driver)" && segments[1] === "kyc");
        if (!allowed) router.replace("/(auth)/verification-progress" as any);
      } else {
        // Fully onboarded — route to the appropriate home screen
        if (inAuthGroup && segments[1] !== "verify-email") {
          const role = normalizeRole(user?.role);
          if (role === "client") router.replace("/(passenger)" as any);
          else router.replace("/(driver)" as any);
        }
      }
    }
  }, [isAuthenticated, isLoading, isAccountReady, segments, user]);

  if (segments[0] !== "info" && segments[0] !== "notifications" && (isLoading || (isAuthenticated && !isAccountReady))) return <WelcomeLoading error={accountError} onRetry={() => void refreshAccount().catch(() => {})} onSignOut={() => void logout()} />;
  if (isAuthenticated && isAccountReady && isStaffRole(user?.role)) return <WelcomeLoading error="This is a MOTA staff account. Sign in to MOTA Control on the web; the app is for drivers and passengers." onRetry={() => void refreshAccount().catch(() => {})} onSignOut={() => void logout()} />;
  if (segments[0] !== "info" && segments[0] !== "notifications" && isAuthenticated && user?.role !== "driver" && user?.isVerified === true && user?.isActive === false) return <WelcomeLoading error="Your account is inactive. Contact MOTA support." onRetry={() => void refreshAccount().catch(() => {})} onSignOut={() => void logout()} />;

  return (
    <>
      <PushNotificationManager />
      <ReleaseNotice />
      <ThemedStack />
      <PrivacyConsentBanner />
    </>
  );
}

function WelcomeLoading({ error, onRetry, onSignOut }: { error?: string; onRetry?: () => void; onSignOut?: () => void }) {
  const { colors, isDark } = useTheme();
  return <View accessibilityLabel="Loading MOTA" style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
    <Image source={isDark ? require("@/assets/images/official-mota-black-logo-removebg-preview.png") : require("@/assets/images/official-mota-white-logo-removebg-preview.png")} resizeMode="contain" style={{ width: 220, height: 100 }} />
    <Text accessibilityRole="text" style={{ color: colors.textSecondary, marginTop: 16 }}>{error || "Checking your account…"}</Text>
    {error ? <><Text accessibilityRole="button" onPress={onRetry} style={{ color: colors.primary, padding: 20 }}>Retry account check</Text><Text accessibilityRole="button" onPress={onSignOut} style={{ color: colors.textSecondary, padding: 20 }}>Sign out</Text></> : null}
  </View>;
}

function ThemedStack() {
  const { colors, isDark } = useTheme();
  // The navigator paints its own background (React Navigation's light grey by default);
  // use MOTA's colours so wide browsers never show grey around centred pages.
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, dark: isDark, colors: { ...base.colors, background: colors.background, card: colors.backgroundCard, text: colors.textPrimary, border: colors.border, primary: colors.primary } };
  }, [isDark, colors]);
  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") document.body.style.backgroundColor = colors.background;
  }, [colors.background]);
  useWebInputStyles(colors, isDark);
  const { wide } = useWideLayout();
  const full = { contentStyle: { backgroundColor: colors.background } };
  return (
    <NavigationThemeProvider value={navigationTheme}>
    <Stack
      screenOptions={{
        headerShown: false,
        headerBackTitle: "Back",
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { color: colors.textPrimary },
        contentStyle: [{ backgroundColor: colors.background }, pageFrame(wide)],
      }}
    >
      {/* Groups and map screens lay themselves out for wide browsers. */}
      <Stack.Screen name="(auth)" options={{ headerShown: false, ...full }} />
      <Stack.Screen name="(driver)" options={{ headerShown: false, ...full }} />
      <Stack.Screen name="(passenger)" options={{ headerShown: false, ...full }} />
      <Stack.Screen name="requests-map" options={{ headerShown: false, ...full }} />
      <Stack.Screen
        name="notifications"
        options={{ presentation: "modal", title: "Notifications" }}
      />
      <Stack.Screen
        name="card"
        options={{ presentation: "modal", title: "MOTA Membership Card" }}
      />
      {FINANCE_ENABLED && (
      <Stack.Screen
        name="send-money"
        options={{ presentation: "modal", title: "Send Money" }}
      />
      )}
      <Stack.Screen
        name="active-ride"
        options={{ presentation: "fullScreenModal", headerShown: false, ...full }}
      />
      <Stack.Screen
        name="log-ride"
        options={{ presentation: "modal", title: "Log Ride" }}
      />
      {FINANCE_ENABLED && (
      <Stack.Screen
        name="loans"
        options={{ presentation: "modal", title: "Loans" }}
      />
      )}
      <Stack.Screen
        name="driver-profile/personal-info"
        options={{ title: "Personal Information" }}
      />
      <Stack.Screen
        name="driver-profile/vehicle-info"
        options={{ title: "Vehicle Information" }}
      />
      <Stack.Screen
        name="driver-profile/documents"
        options={{ title: "Documents & Permits" }}
      />
      <Stack.Screen
        name="driver-profile/more-documents"
        options={{ title: "Add documents" }}
      />
      <Stack.Screen name="+not-found" options={{ title: "Oops!" }} />
    </Stack>
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    ...Feather.font,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider>
      <SafeAreaProvider>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <I18nProvider>
                <MapPreferenceProvider>
                  <GestureHandlerRootView style={{ flex: 1 }}>
                    <KeyboardProvider>
                      <RootLayoutNav />
                      <GlobalAlert />
                    </KeyboardProvider>
                  </GestureHandlerRootView>
                </MapPreferenceProvider>
              </I18nProvider>
            </AuthProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
