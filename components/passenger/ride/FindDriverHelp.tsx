import { Linking, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { SUPPORT_CALL_PHONE, localPhone } from "@/constants/contact";

/** While a rider waits: MOTA support can call drivers and find one for them. */
export function FindDriverHelp() {
  const { colors } = useTheme();
  const t = useT();
  const phone = localPhone(SUPPORT_CALL_PHONE);
  const call = () => { void Linking.openURL(`tel:${SUPPORT_CALL_PHONE}`).catch(() => {}); };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.backgroundCard }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: `${colors.success}22`, alignItems: "center", justifyContent: "center" }}>
        <Feather name="headphones" size={18} color={colors.success} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 14 }}>{t("ux.help_find_title")}</Text>
        <Text style={{ color: colors.textSecondary, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 2 }}>{t("ux.help_find_body", { phone })}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.help_find_call", { phone })} onPress={call}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 40, borderRadius: 20, backgroundColor: colors.success }}>
        <Feather name="phone" size={15} color="#fff" />
        <Text style={{ color: "#fff", fontFamily: "Inter_700Bold", fontSize: 14 }}>{t("ux.call")}</Text>
      </TouchableOpacity>
    </View>
  );
}
