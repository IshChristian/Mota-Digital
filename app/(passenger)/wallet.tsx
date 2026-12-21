import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { createIdempotencyKey, getApiErrorMessage, walletApi } from "@/services/api";
import { isCredit, type WalletTx } from "@/utils/walletLedger";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { normalizeRwandaPhone } from "@/utils/rwandaPhone";
import { safeBack } from "@/utils/navigation";

const QUICK = [1000, 2000, 5000, 10000];
const MIN = 100;
const rwf = (n: number) => `${Math.round(n).toLocaleString()} RWF`;

/**
 * Passenger wallet: the balance, adding money with MoMo step by step, and recent activity.
 * Kept separate from the driver wallet (earnings, withdrawals) so passengers only see what they use.
 */
export default function PassengerWalletScreen() {
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { deposit } = useLocalSearchParams<{ deposit?: string }>();
  const s = styles(colors);

  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState(user?.phone || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // After a top-up request: wait for the person to approve on their phone, then confirm.
  const [waiting, setWaiting] = useState<null | { from: number; amount: number; since: number }>(null);
  const [done, setDone] = useState<number | null>(null);
  const lock = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const [depositY, setDepositY] = useState(0);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet_balance"],
    queryFn: async () => (await walletApi.getBalance()).data,
    refetchInterval: waiting ? 4000 : 30000,
  });
  const balance = Number(data?.balance ?? 0);
  const transactions: WalletTx[] = (data?.recentTransactions || []).slice(0, 15);

  // Opened from "Add money": go straight to the form.
  useEffect(() => {
    if (deposit && depositY) scroll.current?.scrollTo({ y: Math.max(0, depositY - 16), animated: true });
  }, [deposit, depositY]);

  // The money arrived (the balance went up), or give up waiting after 3 minutes.
  useEffect(() => {
    if (!waiting) return;
    if (balance > waiting.from) { setDone(balance - waiting.from); setWaiting(null); return; }
    if (Date.now() - waiting.since > 3 * 60_000) { setWaiting(null); setError(t("ux.topup_timeout")); }
  }, [balance, waiting]);

  const typed = Math.floor(Number(amount.replace(/\D/g, "")) || 0);

  const submit = async () => {
    if (lock.current) return;
    setError("");
    setDone(null);
    if (typed < MIN) { setError(t("ux.topup_min", { min: MIN.toLocaleString() })); return; }
    const momo = normalizeRwandaPhone(phone);
    if (!momo) { setError(t("money.invalid_phone")); return; }
    lock.current = true;
    setBusy(true);
    try {
      await walletApi.cashIn({ amount: typed, phone: momo }, createIdempotencyKey("wallet-cash-in"));
      setWaiting({ from: balance, amount: typed, since: Date.now() });
      setAmount("");
      void queryClient.invalidateQueries({ queryKey: ["wallet_balance"] });
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const txTitle = (tx: WalletTx) => {
    const key = `ux.tx_${tx.type}`;
    const label = t(key);
    return label === key ? (tx.description || tx.type.replaceAll("_", " ")) : label;
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void refetch()} tintColor={colors.primary} />}
      >
        <View style={s.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("drive.back")} onPress={() => safeBack(router)} style={s.back}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text accessibilityRole="header" style={s.title}>{t("ux.wallet")}</Text>
        </View>

        <View style={s.balanceCard}>
          <Text style={s.balanceLabel}>{t("ux.wallet_balance")}</Text>
          {isLoading ? <ActivityIndicator color="#fff" style={{ alignSelf: "flex-start", marginTop: 8 }} /> : <Text accessibilityLiveRegion="polite" style={s.balance}>{rwf(balance)}</Text>}
          {isError ? <Text style={s.balanceHint}>{t("ux.balance_unavailable")}</Text> : <Text style={s.balanceHint}>{t("ux.wallet_use_hint")}</Text>}
        </View>

        {waiting ? (
          <View accessibilityLiveRegion="polite" style={[s.card, s.row]}>
            <ActivityIndicator color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{t("ux.topup_waiting_title")}</Text>
              <Text style={s.muted}>{t("ux.topup_waiting_body", { amount: waiting.amount.toLocaleString() })}</Text>
            </View>
          </View>
        ) : null}
        {done ? (
          <View accessibilityLiveRegion="polite" style={[s.card, s.row, { borderColor: colors.success }]}>
            <Feather name="check-circle" size={22} color={colors.success} />
            <Text style={[s.cardTitle, { flex: 1 }]}>{t("ux.topup_done", { amount: done.toLocaleString() })}</Text>
          </View>
        ) : null}

        <View style={s.card} onLayout={(e) => setDepositY(e.nativeEvent.layout.y)}>
          <Text style={s.cardTitle}>{t("ux.add_money_momo")}</Text>
          <Text style={s.step}>1 · {t("ux.topup_step_amount")}</Text>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {QUICK.map((v) => (
              <TouchableOpacity key={v} accessibilityRole="radio" accessibilityState={{ selected: typed === v }} onPress={() => setAmount(String(v))} style={[s.chip, typed === v && s.chipActive]}>
                <Text style={[s.chipText, typed === v && { color: colors.primary }]}>{v.toLocaleString()}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={s.amountBox}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TextInput accessibilityLabel={t("ux.topup_step_amount")} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder={t("ux.other_amount")} placeholderTextColor={colors.textTertiary} style={s.amountInput} />
            </View>
            <Text style={s.muted}>RWF</Text>
          </View>
          <Text style={s.step}>2 · {t("ux.topup_step_phone")}</Text>
          <RwandaPhoneInput value={phone} onChangeText={setPhone} accessibilityLabel={t("ux.topup_step_phone")} />
          <Text style={s.step}>3 · {t("ux.topup_step_approve")}</Text>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <TouchableOpacity accessibilityRole="button" disabled={busy || !!waiting} onPress={() => void submit()} style={[s.button, (busy || waiting) && { opacity: 0.6 }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{typed >= MIN ? t("ux.add_amount", { amount: typed.toLocaleString() }) : t("ux.add_money")}</Text>}
          </TouchableOpacity>
          <Text style={s.muted}>{t("ux.topup_no_prompt")}</Text>
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>{t("ux.why_wallet")}</Text>
          {["ux.why_wallet_1", "ux.why_wallet_2", "ux.why_wallet_3"].map((key) => (
            <View key={key} style={s.row}><Feather name="check" size={16} color={colors.success} /><Text style={[s.muted, { flex: 1 }]}>{t(key)}</Text></View>
          ))}
        </View>

        <Text style={s.section}>{t("ux.recent_activity")}</Text>
        {!isLoading && !transactions.length ? <Text style={s.muted}>{t("ux.no_activity")}</Text> : null}
        {transactions.map((tx, i) => {
          const credit = isCredit(tx);
          return (
            <View key={tx._id || String(i)} style={[s.row, s.txRow]}>
              <View style={[s.txIcon, { backgroundColor: credit ? `${colors.success}18` : `${colors.error}12` }]}>
                <Feather name={credit ? "arrow-down-left" : "arrow-up-right"} size={18} color={credit ? colors.success : colors.error} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.txTitle} numberOfLines={1}>{txTitle(tx)}</Text>
                <Text style={s.muted}>{new Date(tx.createdAt || Date.now()).toLocaleDateString()}{tx.status === "pending" ? ` · ${t("drive.tx_pending")}` : tx.status === "failed" ? ` · ${t("ux.failed")}` : ""}</Text>
              </View>
              <Text style={[s.txAmount, { color: credit ? colors.success : colors.error }]}>{credit ? "+" : "-"}{Math.abs(Number(tx.amount || 0)).toLocaleString()}</Text>
            </View>
          );
        })}

        <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/info/contact" as any)} style={{ paddingVertical: 12 }}>
          <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold", textAlign: "center" }}>{t("ux.wallet_help")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = (c: any) => StyleSheet.create({
  page: { paddingHorizontal: 16, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.backgroundCard, borderWidth: 1, borderColor: c.border },
  title: { fontSize: 24, fontFamily: "Inter_700Bold", color: c.textPrimary },
  balanceCard: { backgroundColor: c.primary, borderRadius: 20, padding: 20, gap: 4 },
  balanceLabel: { color: "rgba(255,255,255,0.85)", fontFamily: "Inter_600SemiBold", fontSize: 13 },
  balance: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 34 },
  balanceHint: { color: "rgba(255,255,255,0.85)", fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 4 },
  card: { backgroundColor: c.backgroundCard, borderRadius: 18, padding: 16, gap: 10, borderWidth: 1, borderColor: c.border },
  cardTitle: { fontSize: 17, fontFamily: "Inter_700Bold", color: c.textPrimary },
  step: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: c.textPrimary, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  chip: { paddingHorizontal: 16, minHeight: 42, borderRadius: 21, borderWidth: 1, borderColor: c.border, backgroundColor: c.backgroundElevated, alignItems: "center", justifyContent: "center" },
  chipActive: { borderColor: c.primary, backgroundColor: `${c.primary}1A` },
  chipText: { fontFamily: "Inter_600SemiBold", color: c.textPrimary, fontSize: 15 },
  amountBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.inputBg, borderRadius: 12, paddingHorizontal: 14 },
  amountInput: { width: "100%", minHeight: 50, fontSize: 18, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  button: { backgroundColor: c.primary, minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 4 },
  buttonText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 16 },
  muted: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular", color: c.textSecondary },
  error: { color: c.error, fontFamily: "Inter_500Medium" },
  section: { fontSize: 13, fontFamily: "Inter_700Bold", color: c.textSecondary, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 8 },
  txRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  txIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  txTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  txAmount: { fontSize: 15, fontFamily: "Inter_700Bold" },
});
