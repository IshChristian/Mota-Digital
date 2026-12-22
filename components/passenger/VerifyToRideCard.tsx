import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { getApiErrorMessage, kycApi, usersApi } from "@/services/api";
import { cleanIdNumber, isValidIdNumber } from "@/utils/nationalId";

export type VerificationNeeds = { email: boolean; identity: boolean };
const SUBMITTED = ["submitted", "approved", "correction"];

/**
 * Passengers confirm their email and give their national ID number before booking (the backend
 * enforces the same rule with 403 VERIFY_TO_RIDE). No ID photos. Passengers who sent ID photos
 * before this change count as done. Re-checks whenever the screen comes back into view.
 */
export function usePassengerVerification() {
  const { user, refreshAccount } = useAuth();
  const [oldIdSubmitted, setOldIdSubmitted] = useState<boolean | null>(null);
  const passenger = user?.role === "client" || user?.role === "passenger";
  // refreshAccount is a new function on every render; keep the latest in a ref so the
  // focus effect below doesn't re-run (and re-fetch) on every render.
  const refreshAccountRef = useRef(refreshAccount);
  refreshAccountRef.current = refreshAccount;

  const refresh = useCallback(async () => {
    if (!passenger) return;
    try { await refreshAccountRef.current(); } catch { /* keep the cached account */ }
    try {
      const res = await kycApi.getMine();
      setOldIdSubmitted(SUBMITTED.includes(res.data?.data?.status));
    } catch { setOldIdSubmitted(false); }
  }, [passenger]);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const hasId = Boolean(user?.nationalId) || oldIdSubmitted === true;
  const needs: VerificationNeeds | null = !passenger || (oldIdSubmitted === null && !user?.nationalId)
    ? null
    : { email: user?.isEmailVerified !== true, identity: !hasId };
  return { needs, blocked: !!needs && (needs.email || needs.identity), refresh };
}

/**
 * Shown when a new passenger taps Request: the trip they planned stays on screen behind this
 * card, so after the steps they come back and tap Request again.
 */
export function VerifyToRideCard({ needs, onBack }: { needs: VerificationNeeds; onBack?: () => void }) {
  const router = useRouter();
  const { user, refreshAccount } = useAuth();
  const { colors } = useTheme();
  const t = useT();
  const s = styles(colors);
  const [idNumber, setIdNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [idError, setIdError] = useState("");

  // No email yet → add one first (the confirmation code is sent to it); otherwise confirm it.
  const openEmail = () => user?.email
    ? router.push({ pathname: "/(auth)/verify-email", params: { email: user.email } } as any)
    : router.push("/contact-security" as any);

  const saveId = async () => {
    if (!isValidIdNumber(idNumber)) { setIdError(t("gs.id_invalid")); return; }
    setSaving(true);
    setIdError("");
    try {
      await usersApi.updateMe({ nationalId: cleanIdNumber(idNumber) });
      await refreshAccount();
    } catch (e) {
      setIdError(getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={s.card} accessibilityRole="summary">
      <View style={s.head}>
        {onBack ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.back_to_trip")} onPress={onBack} style={s.back}>
            <Feather name="arrow-left" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : <Feather name="shield" size={20} color={colors.primary} />}
        <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>{t("verify.title")}</Text>
      </View>
      <Text style={s.body}>{t("gs.verify_body")}</Text>

      {/* 1. Email */}
      <TouchableOpacity accessibilityRole="button" disabled={!needs.email} onPress={openEmail} style={[s.step, !needs.email && s.stepDone]}>
        <View style={[s.num, !needs.email && { backgroundColor: colors.success }]}>
          {!needs.email ? <Feather name="check" size={14} color="#fff" /> : <Text style={s.numText}>1</Text>}
        </View>
        <Feather name="mail" size={16} color={!needs.email ? colors.success : colors.textPrimary} />
        <Text style={[s.stepText, !needs.email && { color: colors.success }]}>{user?.email ? t("verify.email") : t("ux.verify_add_email")}</Text>
        {!needs.email ? <Text style={[s.small, { color: colors.success }]}>{t("verify.done")}</Text> : <Feather name="chevron-right" size={18} color={colors.textSecondary} />}
      </TouchableOpacity>

      {/* 2. ID number: typed here, no photos */}
      {needs.identity ? (
        <View style={[s.step, { flexDirection: "column", alignItems: "stretch", gap: 10 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={s.num}><Text style={s.numText}>2</Text></View>
            <Feather name="credit-card" size={16} color={colors.textPrimary} />
            <Text style={s.stepText}>{t("gs.id_step")}</Text>
          </View>
          <TextInput value={idNumber} onChangeText={setIdNumber} keyboardType="number-pad" maxLength={20} placeholder="1199880012345678" placeholderTextColor={colors.textTertiary}
            accessibilityLabel={t("auth.national_id")} style={s.input} onSubmitEditing={() => void saveId()} />
          {idError ? <Text accessibilityRole="alert" style={s.error}>{idError}</Text> : null}
          <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => void saveId()} style={[s.save, saving && { opacity: 0.7 }]}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>{t("gs.save_id")}</Text>}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[s.step, s.stepDone]}>
          <View style={[s.num, { backgroundColor: colors.success }]}><Feather name="check" size={14} color="#fff" /></View>
          <Feather name="credit-card" size={16} color={colors.success} />
          <Text style={[s.stepText, { color: colors.success }]}>{t("gs.id_step")}</Text>
          <Text style={[s.small, { color: colors.success }]}>{t("verify.done")}</Text>
        </View>
      )}
      <Text style={s.small2}>{t("ux.verify_then_request")}</Text>
    </View>
  );
}

const styles = (colors: any) =>
  StyleSheet.create({
    card: { gap: 10, paddingVertical: 4 },
    head: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { color: colors.textPrimary, fontSize: 18, fontFamily: "Inter_700Bold" },
    body: { color: colors.textSecondary, fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20 },
    step: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.inputBg },
    stepDone: { borderColor: `${colors.success}55` },
    num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    numText: { color: "#fff", fontSize: 12, fontFamily: "Inter_700Bold" },
    stepText: { flex: 1, color: colors.textPrimary, fontSize: 14, fontFamily: "Inter_600SemiBold" },
    small: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
    small2: { fontSize: 13, fontFamily: "Inter_400Regular", color: colors.textSecondary, lineHeight: 19 },
    back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
    input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, color: colors.textPrimary, fontSize: 16, fontFamily: "Inter_500Medium", backgroundColor: colors.background, letterSpacing: 1 },
    error: { color: colors.error, fontSize: 13, fontFamily: "Inter_500Medium" },
    save: { minHeight: 46, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    saveText: { color: "#fff", fontSize: 15, fontFamily: "Inter_700Bold" },
  });
