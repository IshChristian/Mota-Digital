import React, { useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { useAuth } from "@/context/AuthContext";
import { accountContinuation } from "@/services/accountContinuation";
import { Alert } from "@/components/GlobalAlert";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { GoogleButton } from "@/components/auth/GoogleButton";

export default function WelcomeScreen() {
  const t = useT();
  const router = useRouter();
  const { isAuthenticated, refreshAccount } = useAuth();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const logoSource = isDark
    ? require("@/assets/images/official-mota-black-logo-removebg-preview.png")
    : require("@/assets/images/official-mota-white-logo-removebg-preview.png");

  const handleSelectRole = (role: "driver" | "passenger") => {
    router.push({
      pathname: "/(auth)/register",
      params: { selectedRole: role },
    } as any);
  };
  const [googleError, setGoogleError] = useState("");

  const s = styles(colors, isDark);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[s.container, { paddingTop: 12, paddingBottom: insets.bottom + 20 }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={s.header}>
        <Image source={logoSource} style={s.logo} resizeMode="contain" />
      </View>

      <View style={s.hero}>
        <Text accessibilityRole="header" style={s.title}>{t("ux.welcome_title")}</Text>
        <Text style={s.subtitle}>{t("ux.welcome_sub")}</Text>
      </View>

      {isAuthenticated ? <TouchableOpacity accessibilityRole="button" style={s.secondaryButton} onPress={async () => {
        try { const account = await refreshAccount(); router.replace(accountContinuation(account) as any); }
        catch (error:any) { Alert.alert(t("auth.check_failed"), error?.message || t("auth.retry_first")); }
      }}><Text style={s.secondaryText}>{t("auth.continue_account")}</Text></TouchableOpacity> : null}

      <View style={s.actions}>
        {/* Straight to the map: pick a destination and see prices first, sign up when booking. */}
        <TouchableOpacity accessibilityRole="button" style={s.primaryButton} onPress={() => router.push("/(passenger)" as any)} activeOpacity={0.85}>
          <Feather name="navigation" size={20} color="#fff" />
          <Text style={s.primaryText}>{t("ux.get_ride")}</Text>
        </TouchableOpacity>
        <GoogleButton role="client" onError={setGoogleError} />
        {googleError ? <Text accessibilityRole="alert" style={s.error}>{googleError}</Text> : null}
        <TouchableOpacity accessibilityRole="button" style={s.secondaryButton} onPress={() => router.push("/(auth)/login")}>
          <Text style={s.secondaryText}>{t("ux.have_account_login")}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity accessibilityRole="button" style={s.driverCard} onPress={() => handleSelectRole("driver")} activeOpacity={0.85}>
        <View style={[s.iconBg, { backgroundColor: `${colors.success}18` }]}>
          <MaterialCommunityIcons name="motorbike" size={26} color={colors.success} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.driverTitle}>{t("ux.drive_title")}</Text>
          <Text style={s.driverDesc}>{t("ux.drive_sub")}</Text>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary} />
      </TouchableOpacity>

      <View style={s.footer}>
        <TouchableOpacity onPress={() => router.push("/(auth)/onboarding" as any)}>
          <Text style={s.link}>{t("auth.how_it_works")}</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: "row", gap: 18 }}>
          <TouchableOpacity onPress={() => router.push("/info/privacy" as any)}>
            <Text style={s.footerText}>{t("auth.privacy")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/info/terms" as any)}>
            <Text style={s.footerText}>{t("auth.terms")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    container: { flexGrow: 1, paddingHorizontal: 24, gap: 20, maxWidth: 520, width: "100%", alignSelf: "center" },
    header: { alignItems: "center", marginTop: 8 },
    logo: { width: 170, height: 64 },
    hero: { gap: 8, marginTop: 8 },
    title: { fontSize: 28, lineHeight: 34, fontFamily: "Inter_700Bold", color: colors.textPrimary, textAlign: "center" },
    subtitle: { fontSize: 16, lineHeight: 23, fontFamily: "Inter_400Regular", color: colors.textSecondary, textAlign: "center" },
    actions: { gap: 12, marginTop: 8 },
    primaryButton: { minHeight: 56, borderRadius: 14, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
    primaryText: { color: "#fff", fontSize: 17, fontFamily: "Inter_700Bold" },
    secondaryButton: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
    secondaryText: { color: colors.primary, fontSize: 15, fontFamily: "Inter_600SemiBold", textAlign: "center" },
    error: { color: colors.error, fontFamily: "Inter_500Medium", textAlign: "center" },
    driverCard: {
      flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.backgroundCard, borderRadius: 16, padding: 16,
      borderWidth: 1, borderColor: colors.border, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: isDark ? 0.2 : 0.05, shadowRadius: 8, elevation: 2,
    },
    iconBg: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
    driverTitle: { fontSize: 16, fontFamily: "Inter_700Bold", color: colors.textPrimary },
    driverDesc: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular", color: colors.textSecondary, marginTop: 2 },
    footer: { alignItems: "center", gap: 12, marginTop: "auto", paddingTop: 8 },
    footerText: { fontSize: 14, fontFamily: "Inter_400Regular", color: colors.textSecondary },
    link: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: colors.primary },
  });
