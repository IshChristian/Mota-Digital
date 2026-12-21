import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LANGUAGES, useI18n, type Language } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";

// Written in every language on purpose: the person hasn't chosen one yet.
const HELLO: Record<Language, string> = { rw: "Muraho", en: "Hello", fr: "Bonjour", sw: "Habari" };
const CHOOSE = ["Hitamo ururimi", "Choose your language", "Choisissez votre langue", "Chagua lugha"];
// Kinyarwanda first: most passengers and drivers use it.
const ORDER: Language[] = ["rw", "en", "fr", "sw"];

/** First launch: pick a language before anything else. Shown once; changeable later from the globe button. */
export function LanguageFirst() {
  const { setLanguage } = useI18n();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const s = styles(colors);
  const logo = isDark
    ? require("@/assets/images/official-mota-black-logo-removebg-preview.png")
    : require("@/assets/images/official-mota-white-logo-removebg-preview.png");
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={[s.page, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}>
      <Image source={logo} style={s.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
      <View style={{ gap: 2, marginBottom: 12 }}>
        {CHOOSE.map((line, i) => (
          <Text key={line} accessibilityRole={i === 0 ? "header" : undefined} style={i === 0 ? s.title : s.subtitle}>{line}</Text>
        ))}
      </View>
      {ORDER.map((code) => {
        const label = LANGUAGES.find((l) => l.code === code)?.label ?? code;
        return (
          <TouchableOpacity key={code} accessibilityRole="button" accessibilityLabel={label} onPress={() => void setLanguage(code)} style={s.option}>
            <View style={{ flex: 1 }}>
              <Text style={s.optionTitle}>{label}</Text>
              <Text style={s.optionSub}>{HELLO[code]}</Text>
            </View>
            <Feather name="chevron-right" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24, gap: 12, maxWidth: 520, width: "100%", alignSelf: "center" },
  logo: { width: 160, height: 60, alignSelf: "center", marginBottom: 16 },
  title: { fontSize: 26, fontFamily: "Inter_700Bold", color: c.textPrimary, textAlign: "center" },
  subtitle: { fontSize: 14, fontFamily: "Inter_500Medium", color: c.textSecondary, textAlign: "center" },
  option: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingHorizontal: 20, borderRadius: 18, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.backgroundCard },
  optionTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: c.textPrimary },
  optionSub: { fontSize: 14, fontFamily: "Inter_400Regular", color: c.textSecondary, marginTop: 2 },
});
