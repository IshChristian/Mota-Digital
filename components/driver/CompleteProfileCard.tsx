import { Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { kycApi } from "@/services/api";

/**
 * Home-screen strip: "Complete your profile · N documents to add". Shown only while an
 * optional document (inspection, vocational card, a private driver's permit) is missing.
 */
export function CompleteProfileCard() {
  const t = useT();
  const router = useRouter();
  const { colors } = useTheme();
  const { data } = useQuery({
    queryKey: ["driver_kyc_extras"],
    queryFn: async () => (await kycApi.getMine()).data as { extrasMissing?: string[] },
    staleTime: 60000,
  });
  const missing = data?.extrasMissing || [];
  if (!missing.length) return null;
  const names = missing.map((key) => t(`dkyc.f_${key}`)).join(" · ");
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${t("dkyc.complete_title")}. ${t("dkyc.complete_count", { count: String(missing.length) })}`}
      onPress={() => router.push("/driver-profile/more-documents" as any)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: `${colors.primary}55`, backgroundColor: `${colors.primary}12`, marginBottom: 16 }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: `${colors.primary}22`, alignItems: "center", justifyContent: "center" }}>
        <Feather name="file-plus" size={20} color={colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 15 }}>{t("dkyc.complete_title")}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>{t("dkyc.complete_count", { count: String(missing.length) })} · {names}</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>{t("dkyc.continue_short")}</Text>
        <Feather name="chevron-right" size={18} color={colors.primary} />
      </View>
    </TouchableOpacity>
  );
}
