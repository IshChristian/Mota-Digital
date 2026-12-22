import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useT } from "@/context/I18nContext";
import { Feather } from "@expo/vector-icons";
import { driverApi } from "@/services/api";
import { useTheme } from "@/context/ThemeContext";
import {
  DriverButton,
  DriverCard,
  DriverHeader,
  DriverScreen,
  EmptyState,
  StatusPill,
} from "@/components/driver/DriverUI";

function locationLabel(value: any, fallback: string) {
  if (typeof value === "string" && value.trim()) return value;
  return value?.name || value?.address || fallback;
}

export default function DriverRidesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [tab, setTab] = useState<"today" | "history">("today");
  const [expandedRide, setExpandedRide] = useState<string | null>(null);
  const t = useT();
  // Pages of 20, loaded as the driver scrolls, so older rides are never cut off.
  const query = useInfiniteQuery({
    queryKey: ["driver-rides"],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const response = await driverApi.getRides(pageParam);
      const payload = response.data?.rides ?? response.data?.data ?? response.data;
      return { rows: Array.isArray(payload) ? payload : [], pages: Number(response.data?.pagination?.pages ?? 1), page: pageParam };
    },
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
    retry: 2,
  });

  const rides = useMemo(() => {
    const rows = (query.data?.pages ?? []).flatMap((p) => p.rows);
    if (tab === "history") return rows;
    const today = new Date();
    return rows.filter((ride: any) => {
      const date = new Date(ride.createdAt);
      return (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      );
    });
  }, [query.data, tab]);

  return (
    <DriverScreen>
      <FlatList
        data={rides}
        keyExtractor={(item: any, index) =>
          String(item._id ?? item.id ?? `ride-${index}`)
        }
        contentContainerStyle={styles.content}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => query.refetch()}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (tab === "history" && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
        ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 16 }} color={colors.primary} /> : null}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <DriverHeader
              back
              title={t("dx.rides_title")}
              subtitle={t("dx.rides_sub")}
            />
            <View
              style={[
                styles.tabs,
                { backgroundColor: colors.backgroundElevated },
              ]}
            >
              {(["today", "history"] as const).map((value) => (
                <TouchableOpacity
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === value }}
                  onPress={() => setTab(value)}
                  style={[
                    styles.tab,
                    tab === value && { backgroundColor: colors.backgroundCard },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      {
                        color:
                          tab === value
                            ? colors.textPrimary
                            : colors.textSecondary,
                      },
                    ]}
                  >
                    {value === "today" ? t("dx.today") : t("dx.all_history")}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {query.isError ? (
              <DriverCard>
                <Text style={[styles.errorTitle, { color: colors.error }]}>
                  {t("dx.rides_failed")}
                </Text>
                <Text
                  style={[styles.errorCopy, { color: colors.textSecondary }]}
                >
                  {t("dx.pull_retry")}
                </Text>
              </DriverCard>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.isLoading ? (
            <ActivityIndicator
              style={styles.loader}
              size="large"
              color={colors.primary}
            />
          ) : (
            <EmptyState
              icon="map"
              title={tab === "today" ? t("dx.no_rides_today") : t("dx.no_rides")}
              message={t("dx.no_rides_body")}
              action={
                <DriverButton
                  label={t("dx.view_requests")}
                  icon="radio"
                  onPress={() => router.push("/(driver)/requests")}
                />
              }
            />
          )
        }
        renderItem={({ item }: any) => {
          const rawStatus = String(item.rideStatus ?? item.status ?? "completed");
          const status = rawStatus.replaceAll("_", " ");
          const statusTone =
            status === "completed"
              ? "success"
              : status.includes("cancel")
                ? "danger"
                : "warning";
          return (
            <DriverCard style={styles.card}>
              <View style={styles.cardTop}>
                <StatusPill label={t(`dx.status_${rawStatus}`) === `dx.status_${rawStatus}` ? status : t(`dx.status_${rawStatus}`)} tone={statusTone as any} />
                <Text style={[styles.date, { color: colors.textSecondary }]}>
                  {new Date(item.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </Text>
              </View>
              <View style={styles.route}>
                <View style={styles.routeRail}>
                  <View
                    style={[styles.dot, { backgroundColor: colors.primary }]}
                  />
                  <View
                    style={[styles.line, { backgroundColor: colors.border }]}
                  />
                  <View
                    style={[styles.dot, { backgroundColor: colors.success }]}
                  />
                </View>
                <View style={styles.routeCopy}>
                  <Text
                    style={[styles.location, { color: colors.textPrimary }]}
                    numberOfLines={2}
                  >
                    {locationLabel(
                      item.pickupLocation ?? item.pickup,
                      t("drive.pickup_location"),
                    )}
                  </Text>
                  <Text
                    style={[styles.location, { color: colors.textPrimary }]}
                    numberOfLines={2}
                  >
                    {locationLabel(
                      item.dropoffLocation ?? item.destination,
                      t("drive.destination"),
                    )}
                  </Text>
                </View>
              </View>
              <View style={[styles.footer, { borderTopColor: colors.border }]}>
                <View>
                  <Text
                    style={[styles.metaLabel, { color: colors.textSecondary }]}
                  >
                    {t("drive.distance").toUpperCase()}
                  </Text>
                  <Text
                    style={[styles.metaValue, { color: colors.textPrimary }]}
                  >
                    {Number(item.estimatedDistanceKm ?? item.distance ?? 0).toFixed(1)} km
                  </Text>
                </View>
                <View style={styles.fareBlock}>
                  <Text
                    style={[styles.metaLabel, { color: colors.textSecondary }]}
                  >
                    {(item.driverEarning != null ? t("dx.you_earned") : t("dx.fare")).toUpperCase()}
                  </Text>
                  <Text style={[styles.fare, { color: colors.textPrimary }]}>
                    {Number(item.driverEarning ?? item.fare ?? item.offeredFare ?? 0).toLocaleString()} RWF
                  </Text>
                </View>
              </View>
              <TouchableOpacity accessibilityRole="button" onPress={() => setExpandedRide(expandedRide === String(item._id || item.id) ? null : String(item._id || item.id))} style={{ paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>{expandedRide === String(item._id || item.id) ? t("dx.hide_details") : t("dx.view_details")}</Text>
                <Feather name={expandedRide === String(item._id || item.id) ? "chevron-up" : "chevron-down"} size={16} color={colors.primary} />
              </TouchableOpacity>
              {expandedRide === String(item._id || item.id) && <View style={{ gap: 6, paddingBottom: 12 }}>
                <Text style={{ color: colors.textSecondary }}>{t("dx.ride_id", { id: String(item._id || item.id) })}</Text>
                <Text style={{ color: colors.textSecondary }}>{t("dx.fare_line", { amount: Number(item.fare ?? item.offeredFare ?? 0).toLocaleString() })}{item.commissionAmount != null ? ` · ${t("dx.commission_short", { amount: Number(item.commissionAmount).toLocaleString() })}` : ""}{item.paymentMethod ? ` · ${t(item.paymentMethod === "cash" ? "drive.cash" : item.paymentMethod === "momo" ? "drive.momo" : "drive.wallet")}` : ""}</Text>
                {item.completedAt ? <Text style={{ color: colors.textSecondary }}>{t("dx.completed_at", { when: new Date(item.completedAt).toLocaleString() })}</Text> : null}
                {item.cancellationCode === "passenger_no_show" ? <Text style={{ color: colors.textSecondary }}>{t("dx.no_show_history")}</Text> : (item.cancellationReason || item.cancelReason) ? <Text style={{ color: colors.textSecondary }}>{t("dx.cancel_reason", { reason: String(item.cancellationReason || item.cancelReason) })}</Text> : null}
              </View>}
            </DriverCard>
          );
        }}
      />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 40 },
  headerContent: { gap: 18, marginBottom: 14 },
  tabs: { flexDirection: "row", borderRadius: 16, padding: 4 },
  tab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  card: { gap: 17, marginBottom: 12 },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  date: { fontFamily: "Inter_400Regular", fontSize: 12 },
  route: { flexDirection: "row", gap: 13 },
  routeRail: { width: 12, alignItems: "center", paddingVertical: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  line: { width: 2, flex: 1, minHeight: 36 },
  routeCopy: { flex: 1, gap: 24 },
  location: { fontFamily: "Inter_600SemiBold", fontSize: 14, lineHeight: 19 },
  footer: {
    borderTopWidth: 1,
    paddingTop: 15,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  metaLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  metaValue: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  fareBlock: { alignItems: "flex-end" },
  fare: { fontFamily: "Inter_700Bold", fontSize: 18 },
  loader: { marginTop: 60 },
  errorTitle: { fontFamily: "Inter_700Bold", fontSize: 15 },
  errorCopy: { marginTop: 5 },
});
