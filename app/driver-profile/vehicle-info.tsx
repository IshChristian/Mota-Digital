import { useEffect, useState } from "react";
import { ScrollView, Text, TextInput, TouchableOpacity, View, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { driverApi, kycApi, getApiErrorMessage } from "@/services/api";
import { ScreenHeader } from "@/components/ScreenHeader";

const display = (value: unknown) => typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "null" ? value.trim() : "N/A";

export default function VehicleInfoScreen() {
  const { colors } = useTheme();
  const t = useT();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["driver_profile"], queryFn: async () => { const response = await driverApi.getProfile(); return response.data?.data?.profile || response.data?.data || response.data?.profile || response.data; } });
  const kyc = useQuery({ queryKey: ["driver_kyc"], queryFn: async () => (await kycApi.getMine()).data?.data });
  const data = profile.data;
  // Vehicle name and colour: shown to passengers who tap the vehicle on the map.
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { setName(kyc.data?.vehicleName || ""); setColor(kyc.data?.vehicleColor || ""); }, [kyc.data?.vehicleName, kyc.data?.vehicleColor]);
  const changed = name.trim() !== (kyc.data?.vehicleName || "") || color.trim() !== (kyc.data?.vehicleColor || "");
  const save = async () => {
    const body: Record<string, string> = {};
    if (name.trim()) body.vehicleName = name.trim();
    if (color.trim()) body.vehicleColor = color.trim();
    if (!Object.keys(body).length) return;
    setSaving(true); setMessage(null);
    try {
      await kycApi.updateExtras(body);
      await queryClient.invalidateQueries({ queryKey: ["driver_kyc"] });
      setMessage({ ok: true, text: t("ux.vehicle_saved") });
    } catch (e) {
      setMessage({ ok: false, text: getApiErrorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const row = (label: string, value: unknown, icon: React.ComponentProps<typeof Feather>["name"]) => <View key={label} style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", gap: 12, alignItems: "flex-start" }}><Feather name={icon} size={18} color={colors.primary} /><View style={{ flex: 1, minWidth: 0 }}><Text style={{ color: colors.textSecondary, fontSize: 13 }}>{label}</Text><Text selectable style={{ color: colors.textPrimary, fontSize: 16, marginTop: 4, flexShrink: 1, lineHeight: 23 }}>{display(value)}</Text></View></View>;
  const input = { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 12, padding: 14, color: colors.textPrimary, fontSize: 15, marginTop: 6 } as const;
  return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 70, width: "100%", maxWidth: 720, alignSelf: "center" }} keyboardShouldPersistTaps="handled">
    <ScreenHeader title={t("dp.vehicle_title")} />
    {profile.isLoading ? <ActivityIndicator color={colors.primary} /> : <>
      <View style={{ backgroundColor: colors.backgroundCard, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 24, alignItems: "center", marginBottom: 20 }}><Feather name={kyc.data?.vehicleType === "car" ? "truck" : "navigation"} size={36} color={colors.primary} /><Text style={{ color: colors.textPrimary, fontSize: 26, fontFamily: "Inter_700Bold", marginTop: 12 }}>{display(data?.plateNumber || kyc.data?.plateNumber)}</Text><Text style={{ color: colors.textSecondary }}>{t("dp.plate")}</Text></View>
      <Text style={{ color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 17, marginBottom: 10 }}>{t("dp.vehicle_coop")}</Text>
      <View style={{ backgroundColor: colors.backgroundCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
        {row(t("dp.cooperative"), data?.cooperativeName || kyc.data?.cooperativeName, "users")}
        {row(t("dp.vehicle_type"), kyc.data?.vehicleType, "truck")}
        {row(t("dp.power_type"), kyc.data?.powertrain, "zap")}
        {row(t("dp.verification_status"), kyc.data?.status, "shield")}
      </View>
      {kyc.data ? <View style={{ backgroundColor: colors.backgroundCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 20 }}>
        <Text style={{ color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 16 }}>{t("ux.vehicle_details_title")}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4, lineHeight: 19 }}>{t("ux.vehicle_shown_hint")}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 14 }}>{t("ux.f_vehicleName")}</Text>
        <TextInput accessibilityLabel={t("ux.f_vehicleName")} value={name} onChangeText={setName} maxLength={60} autoCapitalize="words" placeholder="Toyota Corolla, TVS Apache…" placeholderTextColor={colors.textTertiary} style={input} />
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 12 }}>{t("ux.f_vehicleColor")}</Text>
        <TextInput accessibilityLabel={t("ux.f_vehicleColor")} value={color} onChangeText={setColor} maxLength={30} autoCapitalize="words" placeholderTextColor={colors.textTertiary} style={input} />
        {message ? <Text accessibilityRole="alert" style={{ color: message.ok ? colors.success : colors.error, marginTop: 10 }}>{message.text}</Text> : null}
        <TouchableOpacity accessibilityRole="button" disabled={saving || !changed} onPress={() => void save()} style={{ marginTop: 14, minHeight: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", opacity: saving || !changed ? 0.5 : 1 }}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontFamily: "Inter_700Bold", fontSize: 15 }}>{t("ux.save")}</Text>}
        </TouchableOpacity>
      </View> : null}
    </>}
  </ScrollView>;
}
