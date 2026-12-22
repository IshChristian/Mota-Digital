import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { authApi, getApiErrorMessage } from "@/services/api";
import { getPendingGoogleSignup, setPendingGoogleSignup } from "@/services/googleSignupStore";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { normalizeRwandaPhone } from "@/utils/rwandaPhone";
import { cleanIdNumber, isValidIdNumber } from "@/utils/nationalId";
import { safeBack } from "@/utils/navigation";

/**
 * Last step of a Google sign-up: Google gave the name and a confirmed email. MOTA still needs the
 * phone number and, for passengers, the national ID number (no ID photos). Then they can book.
 */
export default function GoogleProfileScreen() {
  const pending = getPendingGoogleSignup();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login } = useAuth();
  const { colors } = useTheme();
  const [firstName, setFirstName] = useState(pending?.profile.firstName || "");
  const [lastName, setLastName] = useState(pending?.profile.lastName || "");
  const [phone, setPhone] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const passenger = pending?.role !== "driver";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const s = styles(colors);

  // Opened without a Google sign-in (e.g. a reload on the web): start again.
  if (!pending) return <Redirect href="/(auth)/welcome" />;

  const submit = async () => {
    const cleanPhone = normalizeRwandaPhone(phone);
    if (!firstName.trim() || !lastName.trim()) { setError(t("ux.name_required")); return; }
    if (!cleanPhone) { setError(t("auth.phone_invalid")); return; }
    if (passenger && !isValidIdNumber(idNumber)) { setError(t("gs.id_invalid")); return; }
    setBusy(true);
    setError("");
    try {
      const res = await authApi.google({ idToken: pending.idToken, role: pending.role, phone: cleanPhone, firstName: firstName.trim(), lastName: lastName.trim(), ...(passenger ? { nationalId: cleanIdNumber(idNumber) } : {}) });
      const data = res.data || {};
      if (data.token && data.user) {
        setPendingGoogleSignup(null);
        await login(data.token, data.user);
      } else setError(data.message || t("error"));
    } catch (e: any) {
      const body = e?.response?.data;
      if (e?.response?.status === 403 && body?.token && body?.user) { setPendingGoogleSignup(null); await login(body.token, body.user); return; }
      // Google's sign-in token lasts about an hour; after that, start again from the Google button.
      if (e?.response?.status === 401) { setPendingGoogleSignup(null); setError(t("ux.google_expired")); return; }
      setError(body?.message || getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("drive.back")} onPress={() => safeBack(router)} style={s.back}>
        <Feather name="arrow-left" size={22} color={colors.textPrimary} />
      </TouchableOpacity>
      <Text accessibilityRole="header" style={s.title}>{t("ux.google_almost")}</Text>
      <Text style={s.body}>{passenger ? t("gs.google_complete_body") : t("ux.google_phone_why")}</Text>
      {pending.profile.email ? (
        <View style={s.emailRow}>
          <Feather name="check-circle" size={16} color={colors.success} />
          <Text style={s.emailText} numberOfLines={1}>{pending.profile.email}</Text>
        </View>
      ) : null}

      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}

      <Text style={s.label}>{t("auth.first_name")}</Text>
      <TextInput style={s.input} value={firstName} onChangeText={setFirstName} autoComplete="given-name" placeholderTextColor={colors.textTertiary} />
      <Text style={s.label}>{t("auth.last_name")}</Text>
      <TextInput style={s.input} value={lastName} onChangeText={setLastName} autoComplete="family-name" placeholderTextColor={colors.textTertiary} />
      <Text style={s.label}>{t("auth.phone_number")}</Text>
      <RwandaPhoneInput value={phone} onChangeText={setPhone} accessibilityLabel={t("auth.phone_number")} />
      {passenger ? (
        <>
          <Text style={s.label}>{t("auth.national_id")}</Text>
          <TextInput style={s.input} value={idNumber} onChangeText={setIdNumber} keyboardType="number-pad" maxLength={20} placeholder="1199880012345678" accessibilityLabel={t("auth.national_id")} placeholderTextColor={colors.textTertiary} />
          <Text style={s.hint}>{t("gs.id_why")}</Text>
        </>
      ) : null}

      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void submit()} style={[s.button, busy && { opacity: 0.7 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{t("ux.finish_signup")}</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 8, gap: 8, maxWidth: 520, width: "100%", alignSelf: "center" },
  back: { alignSelf: "flex-start", padding: 4, marginBottom: 8 },
  title: { fontSize: 26, fontFamily: "Inter_700Bold", color: c.textPrimary },
  body: { fontSize: 15, fontFamily: "Inter_400Regular", color: c.textSecondary, lineHeight: 22 },
  emailRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, marginBottom: 8 },
  emailText: { flex: 1, fontFamily: "Inter_500Medium", color: c.textPrimary },
  label: { fontSize: 14, fontFamily: "Inter_500Medium", color: c.textSecondary, marginTop: 10 },
  input: { backgroundColor: c.inputBg, borderRadius: 12, padding: 14, color: c.textPrimary, fontFamily: "Inter_400Regular", fontSize: 15, borderWidth: 1, borderColor: c.inputBorder },
  button: { backgroundColor: c.primary, borderRadius: 14, minHeight: 54, alignItems: "center", justifyContent: "center", marginTop: 20 },
  buttonText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  error: { color: c.error, fontFamily: "Inter_500Medium", marginTop: 8 },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", color: c.textSecondary, lineHeight: 17 },
});
