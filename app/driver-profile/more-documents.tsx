import { useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import DateTimePicker from "@/components/ui/DateTimePicker";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EXTRA_DOCUMENTS } from "@/components/driver/driverKycSteps";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { kycApi } from "@/services/api";
import { uploadToCloudinary } from "@/services/cloudinary";
import { chooseUploadFile } from "@/services/uploadSource";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Add later" documents: each one is saved on its own, without sending the whole verification again. */
export default function MoreDocumentsScreen() {
  const t = useT();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const kyc = useQuery({ queryKey: ["driver_kyc"], queryFn: async () => (await kycApi.getMine()).data?.data || {} });
  const record = kyc.data || {};
  const isPrivate = record.driverCategory === "private";
  const [pending, setPending] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [dateField, setDateField] = useState<string | null>(null);
  const value = (key: string) => pending[key] ?? (typeof record[key] === "string" ? record[key].slice(0, key.endsWith("ExpiresAt") ? 10 : undefined) : "");

  const docs = EXTRA_DOCUMENTS.filter((d) => !d.privateOnly || isPrivate);

  const upload = async (doc: string) => {
    const label = t(`dkyc.f_${doc}`);
    try {
      const file = await chooseUploadFile(label);
      if (!file?.uri) return;
      setBusy(doc);
      const url = await uploadToCloudinary(file.uri, "mota-docs", file.name || `${doc}.jpg`, file.mimeType || "image/jpeg");
      setPending((p) => ({ ...p, [doc]: url }));
      setMessages((m) => ({ ...m, [doc]: "" }));
    } catch (e: any) {
      setMessages((m) => ({ ...m, [doc]: e?.message || t("kyc.upload_error") }));
    } finally { setBusy(null); }
  };

  const save = async (doc: string, expiry: string) => {
    const body: Record<string, string> = {};
    for (const key of [doc, expiry, ...(doc === "transportPermitDocument" ? ["transportPermitNumber"] : [])]) if (pending[key]) body[key] = pending[key];
    if (!Object.keys(body).length) return;
    setBusy(doc);
    try {
      await kycApi.updateExtras(body);
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !(k in body))));
      setMessages((m) => ({ ...m, [doc]: t("dkyc.extra_saved") }));
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["driver_kyc"] }), queryClient.invalidateQueries({ queryKey: ["driver_kyc_extras"] })]);
    } catch (e: any) {
      setMessages((m) => ({ ...m, [doc]: e?.response?.data?.message || t("dkyc.save_failed") }));
    } finally { setBusy(null); }
  };

  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const card = { backgroundColor: colors.backgroundCard, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14, gap: 10 } as const;
  const input = { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, color: colors.textPrimary, backgroundColor: colors.background } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 70, width: "100%", maxWidth: 720, alignSelf: "center" }}>
      <ScreenHeader title={t("dkyc.more_title")} />
      <Text style={{ color: colors.textSecondary, marginBottom: 16, lineHeight: 20 }}>{t("dkyc.more_body")}</Text>
      {kyc.isLoading ? <ActivityIndicator color={colors.primary} /> : docs.map(({ doc, expiry }) => {
        const has = Boolean(value(doc));
        const changed = Boolean(pending[doc] || pending[expiry] || (doc === "transportPermitDocument" && pending.transportPermitNumber));
        return (
          <View key={doc} style={card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Feather name={has ? "check-circle" : "file-plus"} size={22} color={has ? colors.success : colors.primary} />
              <Text style={{ flex: 1, color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 15 }}>{t(`dkyc.f_${doc}`)}</Text>
              {record[doc] && !pending[doc] ? <Text style={{ color: colors.success, fontSize: 12 }}>{t("dkyc.photo_added")}</Text> : null}
            </View>
            {doc === "transportPermitDocument" ? (
              <TextInput style={input} value={value("transportPermitNumber")} onChangeText={(v) => setPending((p) => ({ ...p, transportPermitNumber: v }))} placeholder={t("dkyc.f_transportPermitNumber")} placeholderTextColor={colors.textSecondary} autoCapitalize="characters" />
            ) : null}
            <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => void upload(doc)} style={[input, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
              {busy === doc ? <ActivityIndicator color={colors.primary} /> : <Feather name="camera" size={18} color={colors.primary} />}
              <Text style={{ color: colors.textPrimary }}>{pending[doc] ? t("dkyc.photo_ready") : has ? t("dkyc.replace_photo") : t("dkyc.add_photo")}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("dkyc.expiry_label")} onPress={() => setDateField(expiry)} style={[input, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
              <Text style={{ color: value(expiry) ? colors.textPrimary : colors.textSecondary }}>{value(expiry) || t("dkyc.expiry_label")}</Text>
              <Feather name="calendar" size={18} color={colors.primary} />
            </TouchableOpacity>
            {dateField === expiry ? <View>
              <DateTimePicker value={value(expiry) ? new Date(`${value(expiry)}T12:00:00`) : today} mode="date" minimumDate={today} onValueChange={(_e: unknown, d: Date) => { if (Platform.OS !== "ios") setDateField(null); if (d) setPending((p) => ({ ...p, [expiry]: ymd(d) })); }} onDismiss={() => setDateField(null)} />
              {Platform.OS === "ios" ? <TouchableOpacity onPress={() => setDateField(null)} style={{ alignSelf: "flex-end", padding: 8 }}><Text style={{ color: colors.primary, fontFamily: "Inter_700Bold" }}>{t("kyc.done")}</Text></TouchableOpacity> : null}
            </View> : null}
            {messages[doc] ? <Text style={{ color: messages[doc] === t("dkyc.extra_saved") ? colors.success : colors.error }}>{messages[doc]}</Text> : null}
            {changed ? (
              <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => void save(doc, expiry)} style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 13, alignItems: "center" }}>
                <Text style={{ color: "#fff", fontFamily: "Inter_700Bold" }}>{t("dkyc.save")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
      <View style={card}>
        <Text style={{ color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 15 }}>{t("dkyc.coop_title")}</Text>
        <TextInput style={input} value={value("cooperativeName")} onChangeText={(v) => setPending((p) => ({ ...p, cooperativeName: v }))} placeholder={t("kyc.coop")} placeholderTextColor={colors.textSecondary} />
        {pending.cooperativeName ? (
          <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={async () => {
            setBusy("coop");
            try { await kycApi.updateExtras({ cooperativeName: pending.cooperativeName }); setPending(({ cooperativeName: _drop, ...rest }) => rest); await queryClient.invalidateQueries({ queryKey: ["driver_kyc"] }); }
            catch (e: any) { setMessages((m) => ({ ...m, coop: e?.response?.data?.message || t("dkyc.save_failed") })); }
            finally { setBusy(null); }
          }} style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 13, alignItems: "center" }}>
            <Text style={{ color: "#fff", fontFamily: "Inter_700Bold" }}>{t("dkyc.save")}</Text>
          </TouchableOpacity>
        ) : null}
        {messages.coop ? <Text style={{ color: colors.error }}>{messages.coop}</Text> : null}
      </View>
    </ScrollView>
  );
}
