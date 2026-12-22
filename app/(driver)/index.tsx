import { SlideButton } from "@/components/driver/SlideButton";
import { CompleteProfileCard } from "@/components/driver/CompleteProfileCard";
import { NotificationBell } from "@/components/NotificationBell";
import { GetAppCard } from "@/components/web/GetAppCard";
import { useRealtimeEvent } from "@/hooks/useRealtime";
import { Alert } from "@/components/GlobalAlert";
import React, { useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Image,
} from "react-native";
import { useRouter as useExpoRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { driverApi, algorithmApi, walletApi } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { useTheme } from "@/context/ThemeContext";
import Colors from "@/constants/colors";
import { useFinanceStore } from "@/store/financeStore";
import { FINANCE_ENABLED } from "@/constants/features";
import { useEffect } from "react";
import { type AlertType } from "@/components/AppAlert";
import { useDriverActiveTrip } from "@/hooks/useDriverActiveTrip";

export default function DashboardScreen() {
  const { user, updateUser, riderStatus: cachedRiderStatus } = useAuth();
  const t = useT();
  const router = useExpoRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(user?.isOnline === true);
  const [toggling, setToggling] = useState(false);
  const [availabilityFeedback, setAvailabilityFeedback] = useState<{ type: AlertType; title: string; message: string } | null>(null);
  // Success notes fade on their own; errors stay until the next try.
  useEffect(() => {
    if (availabilityFeedback?.type !== "success") return;
    const timer = setTimeout(() => setAvailabilityFeedback(null), 5000);
    return () => clearTimeout(timer);
  }, [availabilityFeedback]);
  const { trip } = useDriverActiveTrip(true);

  const { riskScore, migrationStage, fetchRiskScore, fetchMigrationStage } =
    useFinanceStore();

  useEffect(() => {
    if (!FINANCE_ENABLED) return;
    fetchRiskScore();
    fetchMigrationStage();
  }, []);

  // Only use the unified backend dashboard API
  const { data: dashData, refetch: refetchDash } = useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: async () => {
      const res = await driverApi.getDashboard();
      return res.data;
    },
    refetchInterval: 30000, // live events below refresh sooner
  });

  useEffect(() => {
    if (typeof dashData?.isOnline === "boolean") setIsOnline(dashData.isOnline);
  }, [dashData?.isOnline]);

  // Fetch real wallet data for accurate balance & today's net
  const { data: walletData, refetch: refetchWallet } = useQuery({
    queryKey: ["wallet_balance"],
    queryFn: async () => {
      const res = await walletApi.getBalance();
      return res.data;
    },
    refetchInterval: 30000, // live events below refresh sooner
  });

  // Earnings, wallet and ride state change on these server events; no need to poll every few seconds.
  const refreshLive = () => { void refetchDash(); void refetchWallet(); };
  useRealtimeEvent("rideUpdate", refreshLive);
  useRealtimeEvent("paymentUpdate", refreshLive);
  useRealtimeEvent("walletUpdate", refreshLive);
  useRealtimeEvent("rideAssigned", refreshLive);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetchDash(), refetchWallet()]);
    setRefreshing(false);
  };

  const toggleAvailability = async () => {
    if (toggling) return;
    setToggling(true);
    try {
      const newState = !isOnline;
      const response = await driverApi.updateAvailability({ isOnline: newState });
      if (response.data?.isOnline !== newState) throw new Error(t("home.server_unconfirmed"));
      setIsOnline(newState);
      await updateUser({ isOnline: newState, availabilityManuallyOffline: !newState });
      void refetchDash();
      setAvailabilityFeedback({ type: "success", title: newState ? t("home.now_online") : t("home.now_offline"), message: newState ? t("home.can_receive") : t("home.wont_receive") });
    } catch (error: any) {
      setAvailabilityFeedback({ type: "error", title: t("home.unchanged"), message: error?.response?.data?.message || error?.message || t("home.update_failed") });
    } finally {
      setToggling(false);
    }
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t("good_morning");
    if (hour < 18) return t("good_afternoon");
    return t("good_evening");
  };

  const currentTier = (dashData?.tier || user?.tier || "bronze").toLowerCase();
  const dailyRides = dashData?.ridesToday ?? 0;
  const monthlyRides = dashData?.ridesMonth ?? 0;
  const streakDays = dashData?.streak ?? 0;
  const walletBalance = walletData?.balance ?? dashData?.wallet ?? 0;
  const todayNet = walletData?.today?.net ?? dashData?.daily_earnings ?? 0;
  const commissionOwed = Number(walletData?.commissionOwed ?? 0);

  const trophies = dashData?.trophies || [];
  const featuresUnlocked = dashData?.features_unlocked || [];
  const cycleNumber = dashData?.cycle_number ?? 0;
  const tierMultiplier = dashData?.multiplier ?? 1.0;
  const referrals = dashData?.referrals ?? 0;
  const target = dashData?.target ?? 20;

  const tierColor = (Colors.tier as any)[currentTier] || Colors.tier.bronze;

  const getRiskColor = (grade: string) => {
    if (grade === "A" || grade === "B") return "#10B981"; // Green
    if (grade === "C" || grade === "D") return "#F4A261"; // Yellow
    if (grade === "F") return "#E63946"; // Red
    return colors.textSecondary;
  };

  const { width } = useWindowDimensions();
  // Phone and tablet browsers: tighter spacing so the dashboard isn't mostly padding.
  const dense = Platform.OS === "web" && width < 1100;
  const s = withDense(styles(colors, isDark), dense);

  return (
    <>
    <ScrollView
      style={{
        flex: 1,
        backgroundColor: colors.background,
      }}
      contentContainerStyle={{
        paddingHorizontal: dense && width < 600 ? 12 : 16,
        paddingTop: insets.top + (dense ? 12 : 16),
        paddingBottom: insets.bottom + (dense ? 88 : 120),
        width: "100%", maxWidth: 960, alignSelf: "center",
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.primary}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={s.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Image
            source={
              isDark
                ? require("@/assets/images/official-mota-black-logo-removebg-preview.png")
                : require("@/assets/images/official-mota-white-logo-removebg-preview.png")
            }
            style={s.brandLogo}
            resizeMode="contain"
          />
          <Text style={s.greeting}>{getGreeting()},</Text>
          <Text style={s.name}>{user?.firstName || t("dx.driver")}!</Text>
        </View>
        <View style={s.headerActions}>
          {FINANCE_ENABLED && riskScore && (
            <TouchableOpacity
              style={[
                s.iconButton,
                { borderColor: getRiskColor(riskScore.grade) },
              ]}
              onPress={() =>
                Alert.alert(
                  t("wallet_screen.grade_title", { grade: String(riskScore.grade) }),
                  t("wallet_screen.grade_text", { score: String(riskScore.score) }),
                )
              }
            >
              <Text
                style={{
                  fontFamily: "Inter_700Bold",
                  color: getRiskColor(riskScore.grade),
                }}
              >
                {riskScore.grade}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={s.iconButton}
            onPress={() => router.push("/card")}
          >
            <Feather name="credit-card" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <NotificationBell />
        </View>
      </View>

      {trip ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: "/active-ride", params: { rideId: trip._id } } as any)} style={[s.tripCard, { backgroundColor: colors.primary }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.tripTitle}>{t("dx.trip_in_progress")}</Text>
            <Text style={s.tripText} numberOfLines={2}>{t(`dx.trip_status_${trip.rideStatus}`, { place: trip.destination?.name || trip.pickup?.name || "" })}</Text>
          </View>
          <View style={s.tripButton}><Text style={[s.tripButtonText, { color: colors.primary }]}>{t("dx.open")}</Text></View>
        </TouchableOpacity>
      ) : null}

      <CompleteProfileCard />

      {/* Availability Toggle */}
      <View style={s.availabilityCard}>
        <View style={s.availabilityHeader}>
          <View style={s.statusIndicatorRow}>
            <View
              style={[
                s.statusDot,
                { backgroundColor: isOnline ? "#10B981" : "#6B7280" },
              ]}
            />
            <Text style={s.statusText}>{isOnline ? t("home.online") : t("home.offline")}</Text>
          </View>
        </View>
        <Text style={s.availabilityMessage}>
          {isOnline
            ? t("home.available")
            : t("home.not_receiving")}
        </Text>
        <SlideButton key={isOnline ? "offline" : "online"} label={isOnline ? t("home.go_offline") : t("home.go_online")} icon="power" color={isOnline ? "#EF4444" : "#10B981"} loading={toggling} disabled={Boolean(trip) && isOnline} onConfirm={toggleAvailability} />
        {trip && isOnline ? <Text style={[s.availabilityMessage, { marginTop: 10, marginBottom: 0 }]}>{t("dx.offline_after_trip")}</Text> : null}
        {availabilityFeedback ? (
          <View accessibilityLiveRegion="polite" style={[s.feedback, { backgroundColor: availabilityFeedback.type === "error" ? `${colors.error}14` : `${colors.success}14` }]}>
            <Feather name={availabilityFeedback.type === "error" ? "alert-circle" : "check-circle"} size={16} color={availabilityFeedback.type === "error" ? colors.error : colors.success} />
            <Text style={[s.feedbackText, { color: colors.textPrimary }]}>{availabilityFeedback.title} · {availabilityFeedback.message}</Text>
          </View>
        ) : null}
      </View>

      {/* Today: what the driver earned, and what they owe */}
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={() => router.push("/(driver)/wallet" as any)} style={s.walletCard}>
        <View style={s.walletRow}>
          <View style={{ flexShrink: 1 }}>
            <Text style={s.walletLabel}>{t("dx.today_earned")}</Text>
            <Text style={[s.walletAmount, { color: todayNet >= 0 ? colors.success : colors.error }]}>{todayNet.toLocaleString()} RWF</Text>
            <Text style={s.earningsLabel}>{t("dx.today_rides", { n: String(dailyRides), target: String(target) })}</Text>
          </View>
          <View style={s.walletRight}>
            <Text style={s.earningsLabel}>{t("balance")}</Text>
            <Text style={[s.earningsAmount, { color: colors.textPrimary }]}>{walletBalance.toLocaleString()} RWF</Text>
          </View>
        </View>
        <View style={[s.progressTrack, { marginTop: 12 }]}>
          <View style={[s.progressFill, { width: `${Math.min((dailyRides / Math.max(1, target)) * 100, 100)}%` }]} />
        </View>
        {commissionOwed > 0 ? (
          <View style={[s.owedRow, { borderTopColor: colors.border }]}>
            <Feather name="info" size={15} color="#B45309" />
            <Text style={[s.owedText, { color: colors.textPrimary }]}>{t("dx.owe_short", { amount: commissionOwed.toLocaleString() })}</Text>
            <Feather name="chevron-right" size={16} color={colors.textSecondary} />
          </View>
        ) : null}
      </TouchableOpacity>

      {FINANCE_ENABLED && migrationStage?.currentStage === "repayment_trust" && (
        <View style={s.migrationBanner}>
          <Feather name="star" size={20} color="#FFD700" />
          <Text style={s.migrationText}>
            {t("home.savings_unlock")}
          </Text>
        </View>
      )}

      <GetAppCard variant="card" audience="driver" dismissId="driver-home" style={{ marginBottom: 16 }} />

      {/* Quick Actions */}
      <View style={s.quickActionsWrapper}>
        <Text style={s.quickActionsTitle}>{t("home.services")}</Text>
        <View style={s.quickActionsContent}>
          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/(driver)/rides" as any)}
          >
            <View
              style={[s.actionIcon, { backgroundColor: `${colors.primary}18` }]}
            >
              <Feather name="map" size={24} color={colors.primary} />
            </View>
            <Text style={s.actionText}>{t("home.ride_history")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/(driver)/finance" as any)}
          >
            <View
              style={[s.actionIcon, { backgroundColor: `${colors.success}18` }]}
            >
              <Feather name="trending-up" size={24} color={colors.success} />
            </View>
            <Text style={s.actionText}>{t("home.finance")}</Text>
          </TouchableOpacity>

          {FINANCE_ENABLED && (
          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/(driver)/savings" as any)}
          >
            <View
              style={[
                s.actionIcon,
                { backgroundColor: "rgba(244,162,97,0.16)" },
              ]}
            >
              <Feather name="pocket" size={24} color={Colors.accent} />
            </View>
            <Text style={s.actionText}>{t("home.savings")}</Text>
          </TouchableOpacity>
          )}

          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/log-ride")}
          >
            <View
              style={[
                s.actionIcon,
                {
                  backgroundColor: isDark
                    ? "rgba(230,57,70,0.18)"
                    : "rgba(230,57,70,0.12)",
                },
              ]}
            >
              <Feather name="plus-circle" size={24} color={colors.primary} />
            </View>
            <Text style={s.actionText}>{t("log_ride")}</Text>
          </TouchableOpacity>

          {FINANCE_ENABLED && (
            <>
          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/send-money")}
          >
            <View
              style={[
                s.actionIcon,
                {
                  backgroundColor: isDark
                    ? "rgba(16,185,129,0.18)"
                    : "rgba(16,185,129,0.12)",
                },
              ]}
            >
              <Feather name="send" size={24} color={colors.success} />
            </View>
            <Text style={s.actionText}>{t("home.send")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.actionBtn}
            onPress={() => router.push("/loans")}
          >
            <View
              style={[
                s.actionIcon,
                {
                  backgroundColor: isDark
                    ? "rgba(29,53,87,0.8)"
                    : "rgba(29,53,87,0.12)",
                },
              ]}
            >
              <Feather name="briefcase" size={24} color="#81c3d7" />
            </View>
            <Text style={s.actionText}>{t("loans")}</Text>
          </TouchableOpacity>
            </>
          )}

          {/* Fuel Vouchers — Tier 3+ only */}
          {["gold", "platinum", "gorilla"].includes(currentTier) && (
            <TouchableOpacity
              style={s.actionBtn}
              onPress={() => router.push("/fuel-vouchers" as any)}
            >
              <View
                style={[
                  s.actionIcon,
                  {
                    backgroundColor: isDark
                      ? "rgba(255,215,0,0.18)"
                      : "rgba(255,215,0,0.12)",
                  },
                ]}
              >
                <Feather name="zap" size={24} color="#FFD700" />
              </View>
              <Text style={s.actionText}>{t("home.fuel")}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Tier Badge */}
      <View style={[s.tierCard, { borderColor: tierColor }]}>
        <Feather name="award" size={28} color={tierColor} />
        <View style={s.tierInfo}>
          <Text style={[s.tierTitle, { color: tierColor }]}>
            {currentTier.toUpperCase()} {t("tier")}
          </Text>
          <Text style={s.tierSubtitle}>
            {t("dx.multiplier", { x: String(tierMultiplier) })}
          </Text>
        </View>
        {cycleNumber > 0 && (
          <View style={s.cycleTag}>
            <Text style={s.cycleText}>{t("home.cycle")} {cycleNumber}</Text>
          </View>
        )}
      </View>

      {/* Stats Grid */}
      <View style={s.statsGrid}>
        <View style={s.statCard}>
          <Feather
            name="target"
            size={20}
            color={colors.primary}
            style={s.statIcon}
          />
          <Text style={s.statValue}>
            {dailyRides} <Text style={s.statSubValue}>/ {target}</Text>
          </Text>
          <Text style={s.statLabel}>{t("rides_today")}</Text>
          <View style={s.progressTrack}>
            <View
              style={[
                s.progressFill,
                {
                  width: `${Math.min((dailyRides / target) * 100, 100)}%`,
                },
              ]}
            />
          </View>
        </View>

        <View style={s.statCard}>
          <Feather
            name="zap"
            size={20}
            color={Colors.accent}
            style={s.statIcon}
          />
          <Text style={s.statValue}>
            {streakDays} <Text style={s.statSubValue}>{t("dx.days")}</Text>
          </Text>
          <Text style={s.statLabel}>{t("streak")}</Text>
        </View>

        <View style={s.statCard}>
          <Feather
            name="calendar"
            size={20}
            color={colors.success}
            style={s.statIcon}
          />
          <Text style={s.statValue}>{monthlyRides}</Text>
          <Text style={s.statLabel}>{t("monthly_rides")}</Text>
        </View>

        <View style={s.statCard}>
          <Feather name="users" size={20} color="#a8dadc" style={s.statIcon} />
          <Text style={s.statValue}>{referrals}</Text>
          <Text style={s.statLabel}>{t("referrals")}</Text>
        </View>
      </View>

      {/* Trophies Section */}
      {trophies.length > 0 && (
        <View style={s.trophySection}>
          <Text style={s.sectionTitle}>{t("home.trophies")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={s.trophyRow}>
              {trophies.map((trophy: string, idx: number) => (
                <View key={idx} style={s.trophyChip}>
                  <Feather name="award" size={14} color="#FFD700" />
                  <Text style={s.trophyText}>{trophy}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      {/* Features Unlocked */}
      {featuresUnlocked.length > 0 && (
        <View style={s.featuresSection}>
          <Text style={s.sectionTitle}>{t("home.unlocked")}</Text>
          {featuresUnlocked.map((feature: string, idx: number) => (
            <View key={idx} style={s.featureItem}>
              <Feather name="check-circle" size={16} color={colors.success} />
              <Text style={s.featureText}>{feature}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
    </>
  );
}

const styles = (colors: any, isDark: boolean) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 24,
    },
    brandLogo: { width: 104, height: 30, marginBottom: 12 },
    tripCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, padding: 16, marginBottom: 16 },
    tripTitle: { color: "#fff", fontSize: 16, fontFamily: "Inter_700Bold" },
    tripText: { color: "#fff", fontSize: 13, fontFamily: "Inter_500Medium", marginTop: 2 },
    tripButton: { backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
    tripButtonText: { fontFamily: "Inter_700Bold", fontSize: 14 },
    owedRow: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, marginTop: 14, paddingTop: 12 },
    owedText: { flex: 1, fontSize: 13, fontFamily: "Inter_600SemiBold" },
    feedback: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, padding: 10, marginTop: 12 },
    feedbackText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },
    greeting: {
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      color: colors.textSecondary,
    },
    name: {
      fontSize: 24,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
    },
    headerActions: {
      flexShrink: 1, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "45%",
      flexDirection: "row",
      gap: 12,
    },
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      backgroundColor: colors.backgroundCard,
      borderColor: colors.border,
    },
    badge: {
      position: "absolute",
      top: 10,
      right: 12,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
      zIndex: 1,
    },
    tierCard: {
      flexDirection: "row",
      alignItems: "center",
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 16,
      backgroundColor: colors.backgroundCard,
    },
    availabilityCard: {
      backgroundColor: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
      borderRadius: 16,
      padding: 20,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
    },
    availabilityHeader: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 8,
    },
    statusIndicatorRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    statusDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    statusText: {
      fontSize: 18,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
      letterSpacing: 1,
    },
    availabilityMessage: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.textSecondary,
      marginBottom: 16,
    },
    toggleBtn: {
      paddingVertical: 12,
      paddingHorizontal: 24,
      borderRadius: 24,
      width: "100%",
      alignItems: "center",
    },
    toggleBtnText: {
      color: "#fff",
      fontFamily: "Inter_700Bold",
      fontSize: 14,
      letterSpacing: 0.5,
    },
    tierInfo: {
      marginLeft: 16,
      flex: 1,
    },
    tierTitle: {
      fontSize: 18,
      fontFamily: "Inter_700Bold",
    },
    tierSubtitle: {
      fontSize: 12,
      fontFamily: "Inter_500Medium",
      marginTop: 2,
      color: colors.textSecondary,
    },
    cycleTag: {
      backgroundColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    cycleText: {
      fontSize: 11,
      fontFamily: "Inter_600SemiBold",
      color: colors.textSecondary,
    },
    walletCard: {
      padding: 24,
      borderRadius: 16,
      marginBottom: 24,
      backgroundColor: colors.secondary,
    },
    walletRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-end",
    },
    walletLabel: {
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      color: "rgba(255,255,255,0.7)",
      marginBottom: 8,
    },
    walletAmount: {
      fontSize: 32,
      fontFamily: "Inter_700Bold",
      color: "#fff",
    },
    walletRight: {
      alignItems: "flex-end",
    },
    earningsLabel: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
      color: "rgba(255,255,255,0.5)",
      marginBottom: 4,
    },
    earningsAmount: {
      fontSize: 18,
      fontFamily: "Inter_700Bold",
      color: "#10B981",
    },
    quickActionsWrapper: {
      marginBottom: 24,
      padding: 16,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.backgroundCard,
    },
    quickActionsTitle: {
      color: colors.textPrimary,
      fontFamily: "Inter_700Bold",
      fontSize: 17,
      marginBottom: 16,
    },
    quickActionsContent: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 12,
    },
    actionBtn: {
      alignItems: "center",
      justifyContent: "center",
      flexGrow: 1, flexBasis: 88,
      minWidth: 0,
      minHeight: 106,
      paddingHorizontal: 6,
      paddingVertical: 10,
      borderRadius: 16,
      backgroundColor: colors.backgroundElevated,
    },
    actionIcon: {
      width: 56,
      height: 56,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 8,
    },
    actionText: {
      fontSize: 12,
      fontFamily: "Inter_500Medium",
      textAlign: "center",
      color: colors.textPrimary,
    },
    statsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      gap: 12,
    },
    statCard: {
      flexGrow: 1, flexBasis: 140, minWidth: 0,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      backgroundColor: colors.backgroundCard,
      borderColor: colors.border,
    },
    statIcon: {
      marginBottom: 12,
    },
    statValue: {
      fontSize: 24,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
    },
    statSubValue: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    statLabel: {
      fontSize: 12,
      fontFamily: "Inter_500Medium",
      marginTop: 4,
      color: colors.textSecondary,
    },
    progressTrack: {
      height: 4,
      borderRadius: 2,
      marginTop: 12,
      backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
    },
    progressFill: {
      height: 4,
      backgroundColor: colors.primary,
      borderRadius: 2,
    },
    sectionTitle: {
      fontSize: 16,
      fontFamily: "Inter_700Bold",
      color: colors.textPrimary,
      marginBottom: 12,
    },
    trophySection: {
      marginTop: 24,
    },
    trophyRow: {
      flexDirection: "row",
      gap: 10,
    },
    trophyChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: isDark ? "rgba(255,215,0,0.1)" : "rgba(255,215,0,0.12)",
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,215,0,0.2)" : "rgba(255,215,0,0.25)",
    },
    trophyText: {
      fontSize: 13,
      fontFamily: "Inter_600SemiBold",
      color: "#FFD700",
    },
    featuresSection: {
      marginTop: 20,
    },
    featureItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
      paddingHorizontal: 4,
    },
    featureText: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.textPrimary,
    },
    migrationBanner: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: isDark ? "rgba(255,215,0,0.1)" : "rgba(255,215,0,0.15)",
      padding: 16,
      borderRadius: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: isDark ? "rgba(255,215,0,0.3)" : "rgba(255,215,0,0.4)",
      gap: 12,
    },
    migrationText: {
      flex: 1,
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      color: colors.textPrimary,
      lineHeight: 20,
    },
  });

// Web at phone/tablet widths: same layout, less padding and smaller gaps.
const denseOverrides = StyleSheet.create({
  header: { marginBottom: 14 },
  brandLogo: { width: 88, height: 26, marginBottom: 4 },
  name: { fontSize: 22 },
  headerActions: { flexWrap: "nowrap", maxWidth: undefined, gap: 8 },
  iconButton: { width: 40, height: 40, borderRadius: 20 },
  availabilityCard: { padding: 14, marginBottom: 12 },
  availabilityHeader: { marginBottom: 4 },
  statusText: { fontSize: 16 },
  availabilityMessage: { fontSize: 13, marginBottom: 12 },
  toggleBtn: { paddingVertical: 11 },
  tierCard: { padding: 12, marginBottom: 12 },
  tierInfo: { marginLeft: 12 },
  tierTitle: { fontSize: 16 },
  walletCard: { padding: 16, marginBottom: 12 },
  walletLabel: { fontSize: 13, marginBottom: 4 },
  walletAmount: { fontSize: 26 },
  earningsAmount: { fontSize: 16 },
  quickActionsWrapper: { padding: 12, marginBottom: 12, borderRadius: 16 },
  quickActionsTitle: { fontSize: 16, marginBottom: 10 },
  quickActionsContent: { gap: 8 },
  actionBtn: { minHeight: 84, flexBasis: 84, paddingVertical: 8, borderRadius: 14 },
  actionIcon: { width: 42, height: 42, borderRadius: 12, marginBottom: 6 },
  statsGrid: { gap: 8 },
  statCard: { padding: 12, flexBasis: 130 },
  statIcon: { marginBottom: 8 },
  statValue: { fontSize: 20 },
  progressTrack: { marginTop: 8 },
  trophySection: { marginTop: 16 },
  featuresSection: { marginTop: 14 },
});

function withDense<T extends Record<string, any>>(base: T, on: boolean): T {
  if (!on) return base;
  const merged: Record<string, any> = { ...base };
  for (const key of Object.keys(denseOverrides)) merged[key] = [base[key], (denseOverrides as Record<string, any>)[key]];
  return merged as T;
}
