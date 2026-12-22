import { useWindowDimensions } from "react-native";
import { safeBack } from "@/utils/navigation";
import { useState, memo } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Image,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { authApi, isNetworkError } from "@/services/api";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { normalizeRwandaPhone } from "@/utils/rwandaPhone";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { cleanIdNumber, isValidIdNumber } from "@/utils/nationalId";

export default function RegisterScreen() {
  const { selectedRole } = useLocalSearchParams<{ selectedRole?: string }>();
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    nationalId: "",
    password: "",
    role: selectedRole || "passenger",
    referralCode: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showReferral, setShowReferral] = useState(false);
  const isDriver = formData.role === "driver";

  const { login } = useAuth();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();

  const logoSource = isDark
    ? require("@/assets/images/official-mota-black-logo-removebg-preview.png")
    : require("@/assets/images/official-mota-white-logo-removebg-preview.png");

  const update = (key: string, value: string) =>
    setFormData((prev) => ({ ...prev, [key]: value }));

  // Smart phone handling: display without +250 when starts with 07
  const handlePhoneChange = (raw: string) => {
    update("phone", raw);
  };

  const getSubmitPhone = () => normalizeRwandaPhone(formData.phone);

  const handleRegister = async () => {
    // Everyone gives name, phone, ID number and password. Passengers also give an email: they
    // confirm it with a code before their first booking (no ID photos for passengers).
    if (!formData.firstName || !formData.lastName || !formData.phone || !formData.password || !formData.nationalId || (!isDriver && !formData.email.trim())) {
      setError(t("auth.fill_required"));
      return;
    }
    if (!isDriver && !isValidIdNumber(formData.nationalId)) {
      setError(t("gs.id_invalid"));
      return;
    }
    if (!isDriver && !/^\S+@\S+\.\S+$/.test(formData.email.trim())) {
      setError(t("gs.email_invalid"));
      return;
    }
    if (!getSubmitPhone()) {
      setError(t("auth.phone_invalid"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      const submitData = {
        ...formData,
        email: formData.email.trim(),
        nationalId: isDriver ? formData.nationalId.trim() : cleanIdNumber(formData.nationalId),
        phone: getSubmitPhone(),
        role: formData.role === "driver" ? "driver" : "client"
      };
      const res = await authApi.register(submitData);
      const data = res.data || {};
      
      // The backend returns { message, userId, token, user, payment }: sign-up needs no phone code,
      // so the new account is signed in straight away and the root layout routes it.
      if (data.token && data.user) {
        await login(data.token, data.user);
      } else if (data.userId) {
        router.replace("/(auth)/login"); // older backend: sign in to continue
      } else {
        setError(data.message || t("auth.parse_failed"));
      }
    } catch (err: any) {
      // Registration may have been saved even when the response was lost.
      if (isNetworkError(err) || err.response?.status >= 500) {
        try {
          const recovery = await authApi.recoverRegistration({ phone: getSubmitPhone()!, password: formData.password });
          if (recovery.data?.userId) {
            router.replace("/(auth)/login");
            return;
          }
        } catch { /* The result remains uncertain when recovery is unavailable. */ }
        setError(t("auth.unconfirmed"));
      } else {
        setError(err.response?.data?.message || err.message || t("error"));
      }
    } finally {
      setLoading(false);
    }
  };

  const s = styles(colors);
  const { width: windowWidth } = useWindowDimensions();
  const pairNames = windowWidth >= 420;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={[s.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity style={s.themeToggle} onPress={toggleTheme}>
          <Feather name={isDark ? "sun" : "moon"} size={20} color={colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity style={s.backBtn} onPress={() => safeBack(router)}>
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={s.header}>
          <Image source={logoSource} style={s.logo} width={10} resizeMode="contain" />
          <Text style={s.title}>{t("auth.create_account")}</Text>
          <Text style={s.subtitle}>
            {t("auth.join_as", { role: formData.role === "driver" ? t("auth.driver") : t("auth.passenger") })}
          </Text>
        </View>

        {!isDriver ? <View style={{ marginBottom: 20 }}><GoogleButton role="client" onError={setError} divider /></View> : null}

        {error ? <Text accessibilityRole="alert" style={s.errorText}>{error}</Text> : null}

        {/* First and last name side by side when there is room (tablets, desktop). */}
        <View style={pairNames ? { flexDirection: "row", gap: 12 } : undefined}>
          <View style={pairNames ? { flex: 1 } : undefined}>
            <InputField
              label={t("auth.first_name")}
              value={formData.firstName}
              onChangeText={(v: string) => update("firstName", v)}
              placeholder="Jean"
              required
              s={s} colors={colors}
            />
          </View>
          <View style={pairNames ? { flex: 1 } : undefined}>
            <InputField
              label={t("auth.last_name")}
              value={formData.lastName}
              onChangeText={(v: string) => update("lastName", v)}
              placeholder="Mutoni"
              required
              s={s} colors={colors}
            />
          </View>
        </View>

        <View style={s.inputGroup}>
          <Text style={s.label}>
            {t("auth.phone_number")} <Text style={{ color: colors.primary }}>*</Text>
          </Text>
          <Text style={s.hint}>{t("auth.phone_help")}</Text>
          <RwandaPhoneInput value={formData.phone} onChangeText={handlePhoneChange} accessibilityLabel={t("auth.reg_phone")} />
        </View>

        <InputField
          label={t("auth.email")}
          value={formData.email}
          onChangeText={(v: string) => update("email", v)}
          placeholder="jean@example.com"
          keyboardType="email-address"
          required={!isDriver}
          hint={isDriver ? undefined : t("gs.email_why")}
          s={s} colors={colors}
        />

        <InputField
          label={t("auth.national_id")}
          value={formData.nationalId}
          onChangeText={(v: string) => update("nationalId", v)}
          placeholder="1199880012345678"
          keyboardType="numeric"
          required
          hint={isDriver ? undefined : t("gs.id_why")}
          s={s} colors={colors}
        />
        <InputField
          label={t("auth.password")}
          value={formData.password}
          onChangeText={(v: string) => update("password", v)}
          placeholder="••••••••"
          secure
          required
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          s={s} colors={colors}
        />
        {showReferral || formData.referralCode ? (
          <InputField
            label={t("auth.referral")}
            value={formData.referralCode}
            onChangeText={(v: string) => update("referralCode", v.trim().toUpperCase())}
            placeholder="MOTA-XXXX"
            s={s} colors={colors}
          />
        ) : (
          <TouchableOpacity accessibilityRole="button" onPress={() => setShowReferral(true)} style={{ paddingVertical: 8, marginBottom: 8 }}>
            <Text style={s.link}>{t("ux.have_invite")}</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={s.button} onPress={handleRegister} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.buttonText}>{t("register")}</Text>
          )}
        </TouchableOpacity>

        <View style={s.footer}>
          <Text style={s.footerText}>{t("auth.have_account")} </Text>
          <TouchableOpacity onPress={() => router.push("/(auth)/login")}>
            <Text style={s.link}>{t("login")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const InputField = memo(({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secure,
  required,
  hint,
  showPassword,
  setShowPassword,
  s,
  colors,
}: any) => (
  <View style={s.inputGroup}>
    <Text style={s.label}>
      {label}
      {required ? <Text style={{ color: colors.primary }}> *</Text> : null}
    </Text>
    {hint ? <Text style={s.hint}>{hint}</Text> : null}
    {secure ? (
      <View style={s.passwordContainer}>
        <TextInput
          style={s.passwordInput}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!showPassword}
        />
        <TouchableOpacity style={s.eyeIcon} onPress={() => setShowPassword?.(!showPassword)}>
          <Feather name={showPassword ? "eye" : "eye-off"} size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
    ) : (
      <TextInput
        style={s.input}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType || "default"}
        autoCapitalize="none"
      />
    )}
  </View>
));

const styles = (colors: any) =>
  StyleSheet.create({
    container: {
      flexGrow: 1,
      paddingHorizontal: 24,
    },
    themeToggle: {
      alignSelf: "flex-end",
      padding: 8,
    },
    backBtn: {
      marginBottom: 8,
      padding: 4,
      alignSelf: "flex-start",
    },
    header: {
      alignItems: "center",
      marginBottom: 32,
    },
    logo: {
      width: 160,
      height: 60,
      marginBottom: 12,
    },
    title: {
      fontSize: 26,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
    },
    subtitle: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.textSecondary,
      marginTop: 4,
    },
    inputGroup: {
      marginBottom: 16,
    },
    label: {
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      color: colors.textSecondary,
      marginBottom: 6,
    },
    hint: {
      fontSize: 12,
      fontFamily: "Inter_400Regular",
      color: colors.textTertiary,
      marginBottom: 6,
    },
    input: {
      backgroundColor: colors.inputBg,
      borderRadius: 12,
      padding: 14,
      color: colors.textPrimary,
      fontFamily: "Inter_400Regular",
      fontSize: 15,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    phoneRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    passwordContainer: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.inputBg,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    passwordInput: {
      flex: 1,
      padding: 14,
      color: colors.textPrimary,
      fontFamily: "Inter_400Regular",
      fontSize: 15,
    },
    eyeIcon: {
      padding: 14,
    },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      padding: 16,
      alignItems: "center",
      marginTop: 8,
    },
    buttonText: {
      color: "#fff",
      fontSize: 16,
      fontFamily: "Inter_600SemiBold",
    },
    errorText: {
      color: colors.error,
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      marginBottom: 16,
      textAlign: "center",
    },
    footer: {
      flexDirection: "row",
      justifyContent: "center",
      marginTop: 24,
    },
    footerText: {
      color: colors.textSecondary,
      fontFamily: "Inter_400Regular",
      fontSize: 14,
    },
    link: {
      color: colors.primary,
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
    },
  });
