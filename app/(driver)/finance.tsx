import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { driverFinanceApi } from "@/services/api";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { DriverHeader } from "@/components/driver/DriverUI";
import { FINANCE_ENABLED } from "@/constants/features";

type Tx = {
  _id: string;
  type: string;
  amount: number;
  status: string;
  createdAt: string;
};
type Summary = {
  balances: {
    available: number;
    held: number;
    fuelCredits: number;
    savings: number;
    loanOutstanding: number;
  };
  tier: { tier: string };
  kyc: { status: string };
  recentTransactions: Tx[];
};
export default function DriverFinanceScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const t = useT();
  const s = styles(colors);
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await driverFinanceApi.getSummary();
      setData(r.data.data);
      setError("");
    } catch (e: any) {
      setError(e?.response?.data?.message || t("dp.finance_failed"));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <DriverHeader
        back
        title={t("dp.finance_title")}
        subtitle={FINANCE_ENABLED ? t("dp.finance_sub_savings") : t("dp.finance_sub")}
      />
      {error ? (
        <TouchableOpacity onPress={load}>
          <Text style={s.error}>{error} Tap to retry.</Text>
        </TouchableOpacity>
      ) : null}
      {loading && !data ? <ActivityIndicator color={colors.primary} /> : null}
      {data ? (
        <>
          <View style={s.hero}>
            <Text style={s.label}>{t("dp.available")}</Text>
            <Text style={s.amount}>
              {data.balances.available.toLocaleString()} RWF
            </Text>
            <Text style={s.heroSub}>
              {t("dp.held_fuel", { held: data.balances.held.toLocaleString(), fuel: data.balances.fuelCredits.toLocaleString() })}
            </Text>
          </View>
          <View style={s.grid}>
            {[
              ...(FINANCE_ENABLED
                ? [
                    [t("dp.savings"), data.balances.savings, "archive"],
                    [t("dp.loan"), data.balances.loanOutstanding, "file-text"],
                  ]
                : []),
              [t("dp.tier"), data.tier.tier, "award"],
              [t("dp.kyc"), data.kyc.status, "shield"],
            ].map(([label, value, icon]) => (
              <View style={s.card} key={String(label)}>
                <Feather name={icon as any} size={20} color={colors.primary} />
                <Text style={s.cardLabel}>{label}</Text>
                <Text style={s.cardValue}>
                  {typeof value === "number"
                    ? `${value.toLocaleString()} RWF`
                    : String(value).replace("_", " ")}
                </Text>
              </View>
            ))}
          </View>
          <View style={s.actions}>
            <TouchableOpacity
              style={s.action}
              onPress={() => router.push("/(driver)/kyc" as any)}
            >
              <Text style={s.actionText}>{t("dp.verification")}</Text>
              <Feather
                name="chevron-right"
                size={18}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
            {FINANCE_ENABLED && (
              <>
            <TouchableOpacity
              style={s.action}
              onPress={() => router.push("/(driver)/savings" as any)}
            >
              <Text style={s.actionText}>{t("dp.savings")}</Text>
              <Feather
                name="chevron-right"
                size={18}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={s.action}
              onPress={() => router.push("/loans" as any)}
            >
              <Text style={s.actionText}>{t("dp.fine_loans")}</Text>
              <Feather
                name="chevron-right"
                size={18}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
              </>
            )}
            <TouchableOpacity
              style={s.action}
              onPress={() => router.push("/fuel-vouchers" as any)}
            >
              <Text style={s.actionText}>{t("dp.fuel")}</Text>
              <Feather
                name="chevron-right"
                size={18}
                color={colors.textPrimary}
              />
            </TouchableOpacity>
          </View>
          <Text style={s.section}>{t("dp.recent_tx")}</Text>
          {data.recentTransactions.length ? (
            data.recentTransactions.map((tx) => (
              <View style={s.tx} key={tx._id}>
                <View>
                  <Text style={s.txType}>{tx.type.replaceAll("_", " ")}</Text>
                  <Text style={s.txDate}>
                    {new Date(tx.createdAt).toLocaleString()}
                  </Text>
                </View>
                <Text
                  style={[
                    s.txAmount,
                    { color: tx.amount >= 0 ? colors.primary : colors.error },
                  ]}
                >
                  {tx.amount >= 0 ? "+" : ""}
                  {tx.amount.toLocaleString()} RWF
                </Text>
              </View>
            ))
          ) : (
            <Text style={s.empty}>{t("dx.no_transactions")}</Text>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}
const styles = (c: any) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: c.background },
    content: { padding: 18, paddingTop: 52, paddingBottom: 110 },
    header: {
      flexDirection: "row",
      gap: 12,
      alignItems: "center",
      marginBottom: 20,
    },
    back: { padding: 8 },
    title: { fontSize: 24, fontFamily: "Inter_700Bold", color: c.textPrimary },
    sub: { color: c.textSecondary, fontSize: 12 },
    error: {
      padding: 14,
      borderRadius: 12,
      backgroundColor: c.backgroundCard,
      color: c.error,
      marginBottom: 12,
    },
    hero: { backgroundColor: c.primary, borderRadius: 20, padding: 22 },
    label: { color: "#fff", opacity: 0.8 },
    amount: {
      fontSize: 30,
      fontFamily: "Inter_700Bold",
      color: "#fff",
      marginVertical: 8,
    },
    heroSub: { color: "#fff", opacity: 0.85 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
    card: {
      // Two per row, filling the width exactly (a fixed 48% + gap left a ragged right edge).
      flexGrow: 1,
      flexBasis: "40%",
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      padding: 14,
      backgroundColor: c.backgroundCard,
    },
    cardLabel: { color: c.textSecondary, fontSize: 12, marginTop: 12 },
    cardValue: {
      color: c.textPrimary,
      fontFamily: "Inter_600SemiBold",
      marginTop: 4,
      textTransform: "capitalize",
    },
    actions: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      marginTop: 14,
      backgroundColor: c.backgroundCard,
      overflow: "hidden",
    },
    action: {
      flexDirection: "row",
      justifyContent: "space-between",
      padding: 15,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    actionText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold" },
    section: {
      fontSize: 17,
      fontFamily: "Inter_700Bold",
      color: c.textPrimary,
      marginTop: 24,
      marginBottom: 10,
    },
    tx: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 13,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    txType: {
      color: c.textPrimary,
      textTransform: "capitalize",
      fontFamily: "Inter_600SemiBold",
    },
    txDate: { color: c.textSecondary, fontSize: 11, marginTop: 3 },
    txAmount: { fontFamily: "Inter_700Bold" },
    empty: { color: c.textSecondary },
  });
