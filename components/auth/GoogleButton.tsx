import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { authApi, getApiErrorMessage } from "@/services/api";
import { getGoogleIdToken, googleSignInAvailable } from "@/services/googleSignIn";
import { setPendingGoogleSignup } from "@/services/googleSignupStore";

type Props = {
  /** Account type for a brand-new person. Existing accounts keep their own role. */
  role?: "client" | "driver";
  onError: (message: string) => void;
  /** Adds an "or" divider under the button (for screens with a form below). */
  divider?: boolean;
};

/** "Continue with Google": signs in a known account, or opens the short phone step for a new one. */
export function GoogleButton({ role = "client", onError, divider }: Props) {
  const t = useT();
  const router = useRouter();
  const { login } = useAuth();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  if (!googleSignInAvailable) return null;

  const start = async () => {
    if (busy) return;
    onError("");
    setBusy(true);
    try {
      const idToken = await getGoogleIdToken({ title: t("ux.google_continue"), cancel: t("cancel") });
      if (!idToken) return; // closed the Google window
      try {
        const res = await authApi.google({ idToken, role });
        const data = res.data || {};
        if (data.token && data.user) { await login(data.token, data.user); return; }
        if (data.needsProfile) {
          setPendingGoogleSignup({ idToken, role, profile: data.profile || {} });
          router.push("/(auth)/google-profile" as any);
          return;
        }
        onError(data.message || t("error"));
      } catch (e: any) {
        // Signed in but not yet active (a driver still in review): the layout routes them.
        const body = e?.response?.data;
        if (e?.response?.status === 403 && body?.token && body?.user) { await login(body.token, body.user); return; }
        onError(body?.message || getApiErrorMessage(e));
      }
    } catch (e: any) {
      onError(e?.message || t("ux.google_failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t("ux.google_continue")}
        disabled={busy}
        onPress={() => void start()}
        style={[s.button, { backgroundColor: colors.backgroundCard, borderColor: colors.border }]}
      >
        {busy ? <ActivityIndicator color={colors.primary} /> : (
          <>
            <View style={s.g}><Text style={s.gText}>G</Text></View>
            <Text style={[s.label, { color: colors.textPrimary }]}>{t("ux.google_continue")}</Text>
          </>
        )}
      </TouchableOpacity>
      {divider ? (
        <View style={s.dividerRow}>
          <View style={[s.line, { backgroundColor: colors.border }]} />
          <Text style={[s.or, { color: colors.textSecondary }]}>{t("ux.or")}</Text>
          <View style={[s.line, { backgroundColor: colors.border }]} />
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 54, borderRadius: 14, borderWidth: 1.5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 16 },
  g: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff", borderWidth: 1, borderColor: "#DADCE0", alignItems: "center", justifyContent: "center" },
  gText: { color: "#4285F4", fontFamily: "Inter_700Bold", fontSize: 15 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 16 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: 1 },
  or: { fontFamily: "Inter_500Medium", fontSize: 13 },
});
