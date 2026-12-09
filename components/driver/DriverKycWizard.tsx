import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DateTimePicker from "@/components/ui/DateTimePicker";
import { Alert } from "@/components/GlobalAlert";
import { DriverHeader } from "@/components/driver/DriverUI";
import { RoleKycScreen } from "@/components/RoleKycScreen";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { kycApi } from "@/services/api";
import { accountContinuation } from "@/services/accountContinuation";
import { uploadToCloudinary } from "@/services/cloudinary";
import { chooseUploadFile } from "@/services/uploadSource";
import { callNumber } from "@/utils/share";
import { SUPPORT_CALL_PHONE, SUPPORT_WHATSAPP_URL, localPhone } from "@/constants/contact";
import { DRIVER_KINDS, type DriverKind, driverKindOf, firstIncompleteStep, missingForStep, STEP_COUNT } from "./driverKycSteps";

type Form = Record<string, string>;
const dateOnly = (value?: string) => (value ? value.slice(0, 10) : "");

/**
 * Driver verification in 3 short steps (you, your licence, your vehicle). Every upload and every
 * "Next" is saved on the server, so a driver can stop and continue later from the same place.
 * Approved drivers renewing a document keep the full form (RoleKycScreen).
 */
export function DriverKycWizard() {
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = styles(colors);
  const { user, refreshAccount, logout } = useAuth();
  const [form, setForm] = useState<Form>({});
  const [status, setStatus] = useState("not_submitted");
  const [remarks, setRemarks] = useState("");
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [saved, setSaved] = useState<"" | "saving" | "saved" | "failed">("");
  const [message, setMessage] = useState("");
  const [dateField, setDateField] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const [disabled, setDisabled] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await kycApi.getMine();
      const data = res.data?.data || {};
      const values: Form = Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === "string")) as Form;
      for (const key of Object.keys(values)) if (key.endsWith("ExpiresAt")) values[key] = dateOnly(values[key]);
      const filled = { nationalIdNumber: user?.nationalId || "", ...values };
      setForm(filled);
      setStatus(data.status || "not_submitted");
      setRemarks(data.remarks || "");
      setStep(firstIncompleteStep(filled));
    } catch (e: any) {
      // 403 "Account is deactivated": MOTA turned this driver account off. Say so plainly.
      setDisabled(e?.response?.status === 403 && /deactivated/i.test(String(e?.response?.data?.message || "")));
      setLoadError(e?.response?.data?.message || t("dkyc.load_failed"));
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  /** Saves the given values (or the whole form) as a draft. Never throws. */
  const saveDraft = async (values: Form) => {
    const body = Object.fromEntries(Object.entries(values).filter(([, v]) => v && String(v).trim()));
    if (!Object.keys(body).length) return true;
    setSaved("saving");
    try {
      await kycApi.saveDraft(body);
      setSaved("saved");
      return true;
    } catch (e: any) {
      setSaved("failed");
      setMessage(e?.response?.data?.message || t("dkyc.save_failed"));
      return false;
    }
  };

  const upload = async (key: string, label: string) => {
    if (busy || uploading) return;
    try {
      const file = await chooseUploadFile(label);
      if (!file?.uri) return;
      setUploading(key);
      setMessage("");
      const url = await uploadToCloudinary(file.uri, "mota-docs", file.name || `${key}.jpg`, file.mimeType || "image/jpeg");
      set(key, url);
      await saveDraft({ [key]: url });
    } catch (e: any) {
      setMessage(e?.message || t("kyc.upload_error"));
    } finally { setUploading(null); }
  };

  const chooseDate = (_event: unknown, value: Date) => {
    if (Platform.OS !== "ios") setDateField(null);
    if (!dateField || !value) return;
    const text = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
    set(dateField, text);
    void saveDraft({ [dateField]: text });
  };

  const kind = driverKindOf(form);
  const chooseKind = (k: DriverKind) => {
    const values = { driverCategory: DRIVER_KINDS[k].category, vehicleType: DRIVER_KINDS[k].vehicleType };
    setForm((f) => ({ ...f, ...values }));
    void saveDraft(values);
  };

  const next = async () => {
    const missing = missingForStep(step, form);
    if (missing.length) {
      setMessage(t("dkyc.missing", { fields: missing.map((key) => t(`dkyc.f_${key}`)).join(", ") }));
      return;
    }
    setMessage("");
    setBusy(true);
    const ok = await saveDraft(form);
    setBusy(false);
    if (!ok) return;
    if (step < STEP_COUNT - 1) {
      setStep(step + 1);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    await submit();
  };

  const submit = async () => {
    setBusy(true);
    try {
      const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v && String(v).trim()));
      const res = await kycApi.submitMine(body);
      setStatus("submitted");
      const account = await refreshAccount().catch(() => null);
      // First-time verification is approved at once; a corrected one waits for MOTA staff.
      Alert.alert(t("kyc.sent_title"), res.data?.approved ? t("dkyc.sent_body") : t("kyc.sent_body"));
      if (account) router.replace(accountContinuation(account) as any);
    } catch (e: any) {
      setMessage(e?.response?.data?.message || t("kyc.submit_failed"));
    } finally { setBusy(false); }
  };

  if (loading) return <View style={s.center}><ActivityIndicator color={colors.primary} /></View>;
  if (disabled) return (
    <View style={[s.center, { padding: 24, gap: 12 }]}>
      <Feather name="slash" size={36} color={colors.error || "#DC2626"} />
      <Text style={[s.title, { textAlign: "center" }]}>{t("dkyc.disabled_title")}</Text>
      <Text style={[s.body, { textAlign: "center", maxWidth: 420 }]}>{t("dkyc.disabled_body")}</Text>
      <TouchableOpacity accessibilityRole="button" style={[s.primary, { alignSelf: "stretch", maxWidth: 420, width: "100%" }]} onPress={() => void callNumber(SUPPORT_CALL_PHONE)}>
        <Text style={s.primaryText}>{t("dkyc.disabled_call", { phone: localPhone(SUPPORT_CALL_PHONE) })}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" style={[s.secondary, { alignSelf: "stretch", maxWidth: 420, width: "100%" }]} onPress={() => void Linking.openURL(SUPPORT_WHATSAPP_URL)}>
        <Text style={s.secondaryText}>{t("dkyc.disabled_whatsapp")}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" style={{ padding: 12 }} onPress={() => void logout()}>
        <Text style={{ color: colors.textSecondary }}>{t("setup.sign_out")}</Text>
      </TouchableOpacity>
    </View>
  );
  if (loadError) return (
    <View style={[s.center, { padding: 24, gap: 12 }]}>
      <Text style={{ color: colors.textPrimary, textAlign: "center" }}>{loadError}</Text>
      <TouchableOpacity accessibilityRole="button" style={s.primary} onPress={() => void load()}><Text style={s.primaryText}>{t("dkyc.retry")}</Text></TouchableOpacity>
    </View>
  );
  // Approved drivers only come here to renew an expiring document: keep the full form for that.
  if (status === "approved") return <RoleKycScreen kind="driver" />;

  const docTile = (key: string, labelKey: string, hintKey?: string) => {
    const done = Boolean(form[key]);
    const label = t(labelKey);
    return (
      <TouchableOpacity key={key} accessibilityRole="button" accessibilityLabel={`${label}: ${done ? t("dkyc.photo_added") : t("dkyc.add_photo")}`} disabled={busy || !!uploading || status === "submitted"} onPress={() => void upload(key, label)} style={[s.tile, done && s.tileDone]}>
        <View style={[s.tileIcon, { backgroundColor: done ? `${colors.success}22` : `${colors.primary}18` }]}>
          {uploading === key ? <ActivityIndicator color={colors.primary} /> : <Feather name={done ? "check" : key === "selfie" ? "user" : "camera"} size={20} color={done ? colors.success : colors.primary} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.tileTitle}>{label}</Text>
          <Text style={[s.tileSub, done && { color: colors.success }]}>{uploading === key ? t("kyc.uploading") : done ? t("dkyc.photo_added") : hintKey ? t(hintKey) : t("dkyc.add_photo")}</Text>
        </View>
        {done ? <Text style={s.change}>{t("dkyc.change")}</Text> : <Feather name="plus" size={18} color={colors.textSecondary} />}
      </TouchableOpacity>
    );
  };
  const field = (key: string, labelKey: string, props: Partial<React.ComponentProps<typeof TextInput>> = {}) => (
    <View key={key}>
      <Text style={s.label}>{t(labelKey)}</Text>
      <TextInput style={s.input} value={form[key] || ""} onChangeText={(v) => set(key, v)} onBlur={() => form[key] && void saveDraft({ [key]: form[key] })} placeholder={t(labelKey)} placeholderTextColor={colors.textTertiary || colors.textSecondary} editable={status !== "submitted"} {...props} />
    </View>
  );
  const dateButton = (key: string, labelKey: string) => (
    <View key={key}>
      <Text style={s.label}>{t(labelKey)}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(labelKey)} style={[s.input, s.dateRow]} onPress={() => setDateField(key)} disabled={status === "submitted"}>
        <Text style={{ color: form[key] ? colors.textPrimary : colors.textSecondary }}>{form[key] || t("kyc.select_expiry")}</Text>
        <Feather name="calendar" size={18} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const pickerValue = dateField && form[dateField] ? new Date(`${form[dateField]}T12:00:00`) : today;

  const titles = ["dkyc.step1_title", "dkyc.step2_title", "dkyc.step3_title"];
  const bodies = ["dkyc.step1_body", "dkyc.step2_body", "dkyc.step3_body"];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: 24 }]}>
        <DriverHeader back title={t("kyc.title_driver")} subtitle={t("dkyc.step_of", { step: String(step + 1), total: String(STEP_COUNT) })} />
        <View style={s.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: STEP_COUNT, now: step + 1 }}>
          {Array.from({ length: STEP_COUNT }, (_, i) => <View key={i} style={[s.bar, { backgroundColor: i <= step ? colors.primary : colors.border }]} />)}
        </View>

        {status === "submitted" ? <Text style={s.notice}>{user?.kycLevel === "full" ? t("dkyc.in_review") : t("kyc.sent_body")}</Text> : null}
        {remarks && ["correction", "rejected"].includes(status) ? <Text style={[s.notice, { borderColor: colors.error }]}>{t("kyc.review_note", { note: remarks })}</Text> : null}

        <Text style={s.title}>{t(titles[step])}</Text>
        <Text style={s.body}>{t(bodies[step])}</Text>

        {step === 0 ? <>
          {field("nationalIdNumber", "dkyc.f_nationalIdNumber", { keyboardType: "number-pad", maxLength: 16 })}
          {docTile("nationalIdFront", "dkyc.f_nationalIdFront")}
          {docTile("nationalIdBack", "dkyc.f_nationalIdBack")}
          {docTile("selfie", "dkyc.f_selfie", "dkyc.selfie_hint")}
        </> : null}

        {step === 1 ? <>
          {field("drivingLicenseNumber", "dkyc.f_drivingLicenseNumber", { autoCapitalize: "characters" })}
          {docTile("drivingLicenseDocument", "dkyc.f_drivingLicenseDocument")}
          {dateButton("drivingLicenseExpiresAt", "dkyc.f_drivingLicenseExpiresAt")}
        </> : null}

        {step === 2 ? <>
          <Text style={s.label}>{t("dkyc.kind_question")}</Text>
          <View style={s.kinds}>
            {(Object.keys(DRIVER_KINDS) as DriverKind[]).map((k) => (
              <TouchableOpacity key={k} accessibilityRole="radio" accessibilityState={{ selected: kind === k }} disabled={status === "submitted"} onPress={() => chooseKind(k)} style={[s.kind, kind === k && { borderColor: colors.primary, backgroundColor: `${colors.primary}18` }]}>
                <Feather name={DRIVER_KINDS[k].icon} size={20} color={kind === k ? colors.primary : colors.textSecondary} />
                <Text style={s.kindText}>{t(`dkyc.kind_${k}`)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {field("plateNumber", "dkyc.f_plateNumber", { autoCapitalize: "characters" })}
          <Text style={s.label}>{t("kyc.power_type")}</Text>
          <View style={s.kinds}>
            {(["petrol", "diesel", "electric"] as const).map((p) => (
              <TouchableOpacity key={p} accessibilityRole="radio" accessibilityState={{ selected: form.powertrain === p }} disabled={status === "submitted"} onPress={() => { set("powertrain", p); void saveDraft({ powertrain: p }); }} style={[s.chip, form.powertrain === p && { borderColor: colors.primary, backgroundColor: `${colors.primary}18` }]}>
                <Text style={s.kindText}>{t(`kyc.${p}`)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {docTile("vehicleRegistrationDocument", "dkyc.f_vehicleRegistrationDocument", "dkyc.registration_hint")}
          {docTile("insuranceDocument", "dkyc.f_insuranceDocument")}
          {dateButton("insuranceExpiresAt", "dkyc.f_insuranceExpiresAt")}
          {kind && DRIVER_KINDS[kind].category === "public" ? <>
            <Text style={[s.body, { marginTop: 8 }]}>{t("dkyc.permit_note")}</Text>
            {field("transportPermitNumber", "dkyc.f_transportPermitNumber", { autoCapitalize: "characters" })}
            {docTile("transportPermitDocument", "dkyc.f_transportPermitDocument")}
            {dateButton("transportPermitExpiresAt", "dkyc.f_transportPermitExpiresAt")}
          </> : null}
          {kind ? <Text style={[s.body, { marginTop: 8 }]}>{t("dkyc.later_note")}</Text> : null}
        </> : null}

        {dateField ? <View>
          <DateTimePicker value={Number.isNaN(pickerValue.getTime()) || pickerValue < today ? today : pickerValue} mode="date" minimumDate={today} onValueChange={chooseDate} onDismiss={() => setDateField(null)} />
          {Platform.OS === "ios" ? <TouchableOpacity accessibilityRole="button" onPress={() => setDateField(null)} style={{ alignSelf: "flex-end", padding: 12 }}><Text style={{ color: colors.primary, fontFamily: "Inter_700Bold" }}>{t("kyc.done")}</Text></TouchableOpacity> : null}
        </View> : null}

        {message ? <Text accessibilityRole="alert" style={s.error}>{message}</Text> : null}
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Text style={s.saved}>{saved === "saving" ? t("dkyc.saving") : saved === "saved" ? t("dkyc.saved") : saved === "failed" ? t("dkyc.not_saved") : t("dkyc.autosave")}</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {step > 0 ? <TouchableOpacity accessibilityRole="button" style={s.secondary} disabled={busy} onPress={() => { setMessage(""); setStep(step - 1); }}><Text style={s.secondaryText}>{t("dkyc.back")}</Text></TouchableOpacity> : null}
          {status === "submitted" ? (
            <TouchableOpacity accessibilityRole="button" style={[s.primary, { flex: 1 }]} onPress={async () => { const account = await refreshAccount().catch(() => null); if (account) router.replace(accountContinuation(account) as any); }}>
              <Text style={s.primaryText}>{t("dkyc.continue")}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity accessibilityRole="button" style={[s.primary, { flex: 1 }, (busy || !!uploading) && { opacity: 0.6 }]} disabled={busy || !!uploading} onPress={() => void next()}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{step === STEP_COUNT - 1 ? t("dkyc.send") : t("dkyc.next")}</Text>}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.background },
  content: { paddingHorizontal: 18, width: "100%", maxWidth: 640, alignSelf: "center" },
  progress: { flexDirection: "row", gap: 6, marginBottom: 18 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  title: { color: c.textPrimary, fontSize: 22, fontFamily: "Inter_700Bold", marginBottom: 4 },
  body: { color: c.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 14 },
  notice: { color: c.textPrimary, backgroundColor: c.backgroundCard, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, marginBottom: 14 },
  label: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", marginBottom: 6, marginTop: 4 },
  input: { borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 13, color: c.textPrimary, backgroundColor: c.backgroundCard, marginBottom: 12, minWidth: 0 },
  dateRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tile: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, marginBottom: 10, backgroundColor: c.backgroundCard },
  tileDone: { borderColor: c.success || "#16A34A" },
  tileIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  tileTitle: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 15 },
  tileSub: { color: c.textSecondary, fontSize: 12, marginTop: 2 },
  change: { color: c.primary, fontFamily: "Inter_600SemiBold", fontSize: 13 },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  kind: { flexGrow: 1, flexBasis: 100, alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 8, backgroundColor: c.backgroundCard },
  kindText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 13, textAlign: "center" },
  chip: { borderWidth: 1, borderColor: c.border, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 16, backgroundColor: c.backgroundCard },
  error: { color: c.error || "#DC2626", marginTop: 8 },
  footer: { borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.background, paddingHorizontal: 18, paddingTop: 10, gap: 8, width: "100%", maxWidth: 640, alignSelf: "center" },
  saved: { color: c.textSecondary, fontSize: 12, textAlign: "center" },
  primary: { backgroundColor: c.primary, borderRadius: 14, padding: 15, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 15 },
  secondary: { borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingVertical: 15, paddingHorizontal: 20, alignItems: "center" },
  secondaryText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold" },
});
