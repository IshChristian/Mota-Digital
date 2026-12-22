import { Alert } from "@/components/GlobalAlert";
import { rwf, usePricing } from "@/hooks/usePricing";
import React, { useRef, useState } from "react";
import { StyleSheet, Text, View, FlatList, TouchableOpacity, ActivityIndicator, Modal, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RideDetailsSheet } from "@/components/wallet/RideDetailsSheet";
import { buildLedger, isCredit as txIsCredit, type LedgerEntry, type RideEntry, type WalletTx } from "@/utils/walletLedger";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  createIdempotencyKey,
  driverApi,
  getApiErrorMessage,
  ridesApi,
  walletApi,
} from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { isPassengerRole } from "@/constants/roles";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { normalizeRwandaPhone } from "@/utils/rwandaPhone";
import { DriverHeader } from "@/components/driver/DriverUI";
import { useWideLayout } from "@/hooks/useWideLayout";

type ModalType = "cash_in" | "cash_out" | null;

export default function WalletScreen() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  // Shared by drivers and passengers; only the wording differs.
  const passenger = isPassengerRole(user?.role);
  const queryClient = useQueryClient();

  const [modalType, setModalType] = useState<ModalType>(null);
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState(user?.phone || "");
  // Withdrawals can go to any number, so the account password is re-entered every time.
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submissionLock = useRef(false);

  const {
    data: balanceData,
    isLoading: balLoading,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["wallet_balance"],
    queryFn: async () => {
      const res = await walletApi.getBalance();
      return res.data;
    },
    refetchInterval: 5000,
  });

  const balance = balanceData?.balance ?? 0;
  const refreshManually = async () => {
    setManualRefresh(true);
    try { await refetch(); } finally { setManualRefresh(false); }
  };
  const heldBalance = balanceData?.heldBalance ?? 0;
  const commissionOwed = Number(balanceData?.commissionOwed ?? 0);
  const today = balanceData?.today;
  const recentTransactions: WalletTx[] = balanceData?.recentTransactions || [];

  // The rides behind ride payments: fare, route and payment method for each entry.
  const { data: rides = [] } = useQuery({
    queryKey: ["wallet_rides", passenger ? "passenger" : "driver"],
    queryFn: async () => {
      const res = passenger ? await ridesApi.getMyRides(1) : await driverApi.getRides(1);
      return res.data?.rides || res.data?.data?.rides || res.data?.data || [];
    },
    refetchInterval: 30000,
  });
  const ledger = React.useMemo(
    () => buildLedger(recentTransactions, Array.isArray(rides) ? rides : [], passenger),
    [recentTransactions, rides, passenger],
  );
  const [openRide, setOpenRide] = useState<RideEntry | null>(null);
  const [openTx, setOpenTx] = useState<WalletTx | null>(null);

  const openModal = (type: ModalType) => {
    setAmount("");
    setPhone(user?.phone || "");
    setPassword("");
    setSubmitError("");
    setModalType(type);
  };

  const closeModal = () => {
    setModalType(null);
    setAmount("");
    setSubmitError("");
  };

  // The cash-out fee comes out of the amount: withdrawing 7,000 at 2% sends 6,860 to MoMo.
  const { pricing } = usePricing();
  const cashOutPercent = pricing.fees.cashOutPercent;
  const typedAmount = Math.floor(Number(amount) || 0);
  const cashOutFee = Math.round(typedAmount * (cashOutPercent / 100));
  const cashOutReceive = Math.max(0, typedAmount - cashOutFee);

  const handleSubmit = async () => {
    if (submissionLock.current) return;
    const amt = parseFloat(amount);
    if (!amount || isNaN(amt) || amt <= 0) {
      setSubmitError(t("dx.valid_amount"));
      return;
    }
    if (!normalizeRwandaPhone(phone)) {
      setSubmitError(t("money.invalid_phone"));
      return;
    }
    if (modalType !== "cash_in" && !password) {
      setSubmitError(t("money.password_hint"));
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      if (modalType === "cash_in") {
        await walletApi.cashIn(
          { amount: amt, phone: normalizeRwandaPhone(phone) },
          createIdempotencyKey("wallet-cash-in"),
        );
        Alert.alert(t("dx.cash_in_started"), t("dx.cash_in_started_body"));
      } else {
        const response = await walletApi.cashOut(
          { amount: amt, phone: normalizeRwandaPhone(phone)!, password },
          createIdempotencyKey("wallet-cash-out"),
        );
        const result = response.data?.data;
        const receive = typeof result?.payoutAmount === "number" ? result.payoutAmount : amt - Math.round(amt * (cashOutPercent / 100));
        Alert.alert(t("dx.cash_out_received"), t("dx.cash_out_received_body", { amount: rwf(amt), receive: rwf(receive) }));
      }
      closeModal();
      queryClient.invalidateQueries({ queryKey: ["wallet_balance"] });
    } catch (err: any) {
      setSubmitError(getApiErrorMessage(err));
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  };

  const renderTx = ({ item }: { item: LedgerEntry }) => {
    let title: string, sub: string, credit: boolean, amount: number, icon: string, extra = "";
    if (item.kind === "ride") {
      // Driver: the fare is money in, the commission shows underneath. Passenger: the fare paid.
      credit = !passenger;
      amount = item.fare;
      icon = "navigation";
      title = t("ride_log.ride_payment");
      const method = item.method === "cash" ? t("ride_log.cash") : item.method === "momo" ? t("ride_log.momo") : t("ride_log.wallet");
      sub = `${new Date(item.createdAt || Date.now()).toLocaleDateString()} · ${method}${item.pending ? ` · ${t("drive.tx_pending")}` : ""}`;
      if (!passenger && item.commission > 0) {
        extra = t(item.commissionOwed ? "ride_log.commission_owed" : "ride_log.commission_paid", { amount: item.commission.toLocaleString() });
      }
    } else {
      const tx = item.tx;
      // The backend signs amounts (negative = money out); a few deduction types are stored positive.
      credit = txIsCredit(tx);
      amount = Math.abs(Number(tx.amount || 0));
      icon = credit ? "arrow-down-left" : "arrow-up-right";
      title = tx.description || tx.type.replaceAll("_", " ");
      sub = `${new Date(tx.createdAt || Date.now()).toLocaleDateString()}${tx.status === "pending" ? ` · ${t(tx.type === "platform_commission" ? "drive.tx_owed" : "drive.tx_pending")}` : ""}${tx.status === "failed" ? " · failed" : ""}`;
    }
    const amtColor = credit ? colors.success : colors.error;

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.7}
        onPress={() => (item.kind === "ride" ? setOpenRide(item) : setOpenTx(item.tx))}
        style={s.txCard}
      >
        <View style={[s.txIcon, { backgroundColor: credit ? `${colors.success}18` : `${colors.error}10` }]}>
          <Feather name={icon as any} size={20} color={amtColor} />
        </View>
        <View style={s.txInfo}>
          <Text style={s.txTitle} numberOfLines={2}>{title}</Text>
          <Text style={s.txDate}>{sub}</Text>
          {extra ? <Text style={[s.txDate, { color: colors.error, marginTop: 2 }]}>{extra}</Text> : null}
        </View>
        <Text style={[s.txAmount, { color: amtColor }]}>
          {credit ? "+" : "-"}
          {amount.toLocaleString()}
        </Text>
        <Feather name="chevron-right" size={16} color={colors.textTertiary} style={{ marginLeft: 6 }} />
      </TouchableOpacity>
    );
  };

  const s = styles(colors);
  const { wide } = useWideLayout();
  const balanceCard = (
    <>
            {/* Balance Card */}
            <View style={s.balanceCard}>
              <Text style={s.balanceLabel}>{t("wallet_screen.total")}</Text>
              {balLoading ? (
                <ActivityIndicator color="#fff" style={{ marginVertical: 8 }} />
              ) : (
                <>
                  <Text style={s.balanceAmount}>
                    {balance.toLocaleString()} RWF
                  </Text>
                  {heldBalance > 0 ? (
                    <Text style={s.heldBalance}>
                      {t("wallet_screen.held", { amount: heldBalance.toLocaleString() })}
                    </Text>
                  ) : null}

                  {today && (
                    <View style={s.todayStatsRow}>
                      <View style={s.todayStat}>
                        <Text style={s.todayStatLabel}>{t(passenger ? "wallet_screen.today_in_passenger" : "wallet_screen.today_in_driver")}</Text>
                        <Text
                          style={[s.todayStatValue, { color: colors.success }]}
                        >
                          +{today.income?.toLocaleString()} RWF
                        </Text>
                      </View>
                      <View style={s.todayStatDivider} />
                      <View style={s.todayStat}>
                        <Text style={s.todayStatLabel}>{t("wallet_screen.today_net")}</Text>
                        <Text style={[s.todayStatValue, { color: "#fff" }]}>
                          {today.net > 0 ? "+" : ""}
                          {today.net?.toLocaleString()} RWF
                        </Text>
                      </View>
                    </View>
                  )}
                </>
              )}

              <View style={s.actions}>
                <TouchableOpacity
                  style={s.actionBtn}
                  onPress={() => openModal("cash_in")}
                >
                  <View style={s.iconCircle}>
                    <Feather name="download" size={18} color="#fff" />
                  </View>
                  <Text style={s.actionText}>{t("dx.cash_in")}</Text>
                </TouchableOpacity>
                <View style={s.divider} />
                <TouchableOpacity
                  style={s.actionBtn}
                  onPress={() => openModal("cash_out")}
                >
                  <View style={s.iconCircle}>
                    <Feather name="upload" size={18} color="#fff" />
                  </View>
                  <Text style={s.actionText}>{t("dx.cash_out")}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {!passenger && commissionOwed > 0 ? (
              <View style={[s.owedCard, { borderColor: "#B4530955", backgroundColor: "#B4530912" }]} accessibilityRole="summary">
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Feather name="info" size={18} color="#B45309" />
                  <Text style={[s.owedTitle, { color: colors.textPrimary }]}>{t("dx.owe_title", { amount: commissionOwed.toLocaleString() })}</Text>
                </View>
                <Text style={[s.owedBody, { color: colors.textSecondary }]}>{t("dx.owe_body")}</Text>
                <TouchableOpacity accessibilityRole="button" onPress={() => { openModal("cash_in"); setAmount(String(Math.max(100, commissionOwed - balance))); }} style={[s.owedButton, { backgroundColor: colors.primary }]}>
                  <Text style={s.owedButtonText}>{t("dx.owe_pay")}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

    </>
  );

  return (
    <View style={[s.container, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <DriverHeader
          title={t("wallet")}
          subtitle={t(passenger ? "wallet_screen.subtitle_passenger" : "wallet_screen.subtitle_driver")}
        />
      </View>

      <View style={wide ? s.wideRow : { flex: 1 }}>
      {wide ? <View style={s.wideAside}>{balanceCard}</View> : null}
      <FlatList
        style={{ flex: 1 }}
        data={ledger}
        keyExtractor={(item) => item.key}
        renderItem={renderTx}
        contentContainerStyle={s.listContent}
        refreshing={manualRefresh}
        onRefresh={refreshManually}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {!wide ? balanceCard : null}
            <Text style={s.sectionTitle}>{t("transactions")}</Text>
          </>
        }
        ListEmptyComponent={
          !isFetching ? (
            <View style={s.emptyState}>
              <Feather
                name="file-text"
                size={48}
                color={colors.textSecondary}
                style={{ marginBottom: 16 }}
              />
              <Text style={s.emptyTitle}>{t("dx.no_transactions")}</Text>
            </View>
          ) : null
        }
      />
      </View>

      <RideDetailsSheet entry={openRide} tx={openTx} passenger={passenger} onClose={() => { setOpenRide(null); setOpenTx(null); }} />

      {/* Cash In / Cash Out Modal */}
      <Modal
        visible={!!modalType}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <View style={[s.modalOverlay, wide && s.modalOverlayWide]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={wide ? { width: "100%", maxWidth: 480 } : undefined}
          >
            <View style={[s.modalSheet, wide && s.modalDialog]}>
              <View style={s.modalHandle} />

              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  {modalType === "cash_in"
                    ? t("dx.cash_in_title")
                    : t("dx.cash_out_title")}
                </Text>
                <TouchableOpacity onPress={closeModal}>
                  <Feather name="x" size={24} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={s.modalDesc}>
                {modalType === "cash_in"
                  ? t("dx.cash_in_body")
                  : t("dx.cash_out_body")}
              </Text>

              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>{modalType === "cash_in" ? t("dx.momo_number") : t("money.withdraw_to")}</Text>
                <RwandaPhoneInput value={phone} onChangeText={setPhone} accessibilityLabel={t("dx.momo_number")} />
              </View>

              {modalType !== "cash_in" ? (
                <View style={s.inputGroup}>
                  <Text style={s.inputLabel}>{t("money.password_confirm")}</Text>
                  <TextInput
                    style={[s.modalInput, s.passwordInput]}
                    placeholder={t("money.password_hint")}
                    placeholderTextColor={colors.textTertiary}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete="current-password"
                    accessibilityLabel={t("money.password_confirm")}
                  />
                </View>
              ) : null}

              <View style={s.inputGroup}>
                <Text style={s.inputLabel}>{t("dx.amount_rwf")}</Text>
                <View style={s.inputRow}>
                  <Text style={s.currencyLabel}>RWF</Text>
                  <TextInput
                    style={s.modalInput}
                    placeholder="0"
                    placeholderTextColor={colors.textTertiary}
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              {modalType !== "cash_in" && typedAmount > 0 && cashOutPercent > 0 ? (
                <View style={s.feeBreakdown}>
                  <Text style={s.feeLine}>Cash-out fee ({cashOutPercent}%): −{rwf(cashOutFee)}</Text>
                  <Text style={s.feeReceive}>You receive {rwf(cashOutReceive)}</Text>
                </View>
              ) : null}

              {/* Quick amounts */}
              <View style={s.quickAmounts}>
                {[1000, 2000, 5000, 10000].map((a) => (
                  <TouchableOpacity
                    key={a}
                    style={[
                      s.quickAmtBtn,
                      amount === String(a) && s.quickAmtActive,
                    ]}
                    onPress={() => setAmount(String(a))}
                  >
                    <Text
                      style={[
                        s.quickAmtText,
                        amount === String(a) && s.quickAmtTextActive,
                      ]}
                    >
                      {(a / 1000).toFixed(0)}K
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {submitError ? (
                <View style={s.errorRow}>
                  <Feather name="alert-circle" size={14} color={colors.error} />
                  <Text style={s.errorText}>{submitError}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={s.submitBtn}
                onPress={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={s.submitText}>
                    {modalType === "cash_in"
                      ? t("dx.start_cash_in")
                      : t("dx.send_withdrawal")}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const owedStyles = {
  owedCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8, marginBottom: 16 },
  owedTitle: { flex: 1, fontSize: 15, fontFamily: "Inter_700Bold" },
  owedBody: { fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 19 },
  owedButton: { alignSelf: "flex-start", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  owedButtonText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },
} as const;

const styles = (colors: any) =>
  StyleSheet.create({
    ...owedStyles,
    container: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 16, paddingVertical: 16 },
    title: {
      fontSize: 28,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
    },
    listContent: { paddingHorizontal: 16, paddingBottom: 100 },
    wideRow: { flex: 1, flexDirection: "row", gap: 24, paddingHorizontal: 20 },
    wideAside: { width: 380, paddingTop: 4 },
    balanceCard: {
      backgroundColor: colors.secondary,
      borderRadius: 20,
      padding: 24,
      marginBottom: 28,
    },
    balanceLabel: {
      fontSize: 13,
      fontFamily: "Inter_500Medium",
      color: "rgba(255,255,255,0.7)",
      marginBottom: 6,
    },
    balanceAmount: {
      fontSize: 36,
      fontFamily: "Inter_700Bold",
      color: "#fff",
      marginBottom: 16,
    },
    heldBalance: {
      color: "rgba(255,255,255,0.8)",
      fontFamily: "Inter_500Medium",
      fontSize: 12,
      marginBottom: 12,
    },
    todayStatsRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: "rgba(0,0,0,0.15)",
      borderRadius: 12,
      padding: 12,
      marginBottom: 24,
    },
    todayStat: { flex: 1, alignItems: "center" },
    todayStatLabel: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
      color: "rgba(255,255,255,0.7)",
      marginBottom: 4,
    },
    todayStatValue: { fontSize: 15, fontFamily: "Inter_700Bold" },
    todayStatDivider: {
      width: 1,
      height: 24,
      backgroundColor: "rgba(255,255,255,0.2)",
    },
    actions: { flexDirection: "row", alignItems: "center" },
    actionBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 10,
    },
    divider: { width: 1, height: 32, backgroundColor: "rgba(255,255,255,0.2)" },
    iconCircle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: "rgba(255,255,255,0.2)",
      alignItems: "center",
      justifyContent: "center",
    },
    actionText: {
      color: "#fff",
      fontFamily: "Inter_600SemiBold",
      fontSize: 14,
    },
    sectionTitle: {
      fontSize: 18,
      fontFamily: "Inter_600SemiBold",
      color: colors.textPrimary,
      marginBottom: 16,
    },
    txCard: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    txIcon: {
      width: 46,
      height: 46,
      borderRadius: 23,
      alignItems: "center",
      justifyContent: "center",
      marginRight: 14,
    },
    txInfo: { flex: 1 },
    txTitle: {
      fontSize: 15,
      fontFamily: "Inter_600SemiBold",
      color: colors.textPrimary,
      marginBottom: 3,
      textTransform: "capitalize",
    },
    txDate: {
      fontSize: 12,
      fontFamily: "Inter_400Regular",
      color: colors.textSecondary,
    },
    txAmount: { fontSize: 16, fontFamily: "Inter_700Bold" },
    emptyState: { alignItems: "center", paddingVertical: 48 },
    emptyTitle: {
      fontSize: 15,
      fontFamily: "Inter_500Medium",
      color: colors.textSecondary,
    },
    // Modal
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: "flex-end",
    },
    // Wide browsers: centred dialog instead of a full-width bottom sheet.
    modalOverlayWide: { justifyContent: "center", alignItems: "center", padding: 24 },
    modalDialog: { borderRadius: 24, paddingBottom: 28 },
    modalSheet: {
      backgroundColor: colors.backgroundCard,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 24,
      paddingBottom: 40,
    },
    modalHandle: {
      width: 40,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      alignSelf: "center",
      marginBottom: 20,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    modalTitle: {
      fontSize: 18,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
    },
    modalDesc: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.textSecondary,
      marginBottom: 20,
      lineHeight: 20,
    },
    inputGroup: { marginBottom: 16 },
    inputLabel: {
      fontSize: 13,
      fontFamily: "Inter_500Medium",
      color: colors.textSecondary,
      marginBottom: 8,
    },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.inputBg,
      borderRadius: 12,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    currencyLabel: {
      fontSize: 14,
      fontFamily: "Inter_600SemiBold",
      color: colors.textSecondary,
      marginRight: 8,
    },
    passwordInput: {
      flex: 0,
      backgroundColor: colors.inputBg,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      borderRadius: 12,
    },
    modalInput: {
      flex: 1,
      padding: 14,
      color: colors.textPrimary,
      fontFamily: "Inter_400Regular",
      fontSize: 16,
    },
    quickAmounts: { flexDirection: "row", gap: 8, marginBottom: 20 },
    quickAmtBtn: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      backgroundColor: colors.backgroundElevated,
    },
    quickAmtActive: {
      borderColor: colors.primary,
      backgroundColor: `${colors.primary}18`,
    },
    quickAmtText: {
      fontSize: 13,
      fontFamily: "Inter_600SemiBold",
      color: colors.textSecondary,
    },
    quickAmtTextActive: { color: colors.primary },
    feeBreakdown: {
      marginTop: -4,
      marginBottom: 12,
      gap: 2,
    },
    feeLine: {
      fontSize: 12,
      fontFamily: "Inter_400Regular",
      color: colors.textSecondary,
    },
    feeReceive: {
      fontSize: 14,
      fontFamily: "Inter_600SemiBold",
      color: colors.textPrimary,
    },
    errorRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginBottom: 12,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.error,
    },
    submitBtn: {
      backgroundColor: colors.primary,
      borderRadius: 12,
      padding: 16,
      alignItems: "center",
    },
    submitText: {
      color: "#fff",
      fontSize: 16,
      fontFamily: "Inter_600SemiBold",
    },
  });
