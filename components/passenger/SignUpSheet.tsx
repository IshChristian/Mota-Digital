import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { GoogleButton } from "@/components/auth/GoogleButton";

/**
 * Shown to someone without an account when they tap Request (or another action that needs one).
 * Their trip is saved first, so after signing up they come back to it and tap Request.
 */
export function SignUpSheet({ visible, onClose, reason = "book" }: { visible: boolean; onClose: () => void; reason?: "book" | "account" }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const t = useT();
  const [error, setError] = useState("");
  const s = styles(colors);
  const go = (path: any) => { onClose(); router.push(path); };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("cancel")} style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={s.handle} />
        <View style={s.head}>
          <Text accessibilityRole="header" style={s.title}>{t(reason === "book" ? "gs.title_book" : "gs.title_account")}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("cancel")} onPress={onClose} hitSlop={10}>
            <Feather name="x" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <Text style={s.body}>{t(reason === "book" ? "gs.body_book" : "gs.body_account")}</Text>

        <GoogleButton role="client" onError={setError} />
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}

        <TouchableOpacity accessibilityRole="button" style={s.secondary} onPress={() => go({ pathname: "/(auth)/register", params: { selectedRole: "passenger" } })}>
          <Feather name="smartphone" size={18} color={colors.textPrimary} />
          <Text style={s.secondaryText}>{t("gs.with_phone")}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={s.link} onPress={() => go("/(auth)/login")}>
          <Text style={s.linkText}>{t("gs.have_account")}</Text>
        </TouchableOpacity>
        <Text style={s.small}>{t("gs.what_we_ask")}</Text>
      </View>
    </Modal>
  );
}

const styles = (colors: any) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.surface ?? colors.background, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, gap: 12, width: "100%", maxWidth: 560, alignSelf: "center" },
    handle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 4 },
    head: { flexDirection: "row", alignItems: "center", gap: 12 },
    title: { flex: 1, color: colors.textPrimary, fontSize: 20, fontFamily: "Inter_700Bold" },
    body: { color: colors.textSecondary, fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20, marginBottom: 4 },
    error: { color: colors.error, fontSize: 13, fontFamily: "Inter_500Medium" },
    secondary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
    secondaryText: { color: colors.textPrimary, fontSize: 15, fontFamily: "Inter_600SemiBold" },
    link: { alignItems: "center", paddingVertical: 8 },
    linkText: { color: colors.primary, fontSize: 15, fontFamily: "Inter_600SemiBold" },
    small: { color: colors.textTertiary ?? colors.textSecondary, fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 17 },
  });
