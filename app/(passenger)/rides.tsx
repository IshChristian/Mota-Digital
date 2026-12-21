import React, { useState } from "react";
import {
  ActivityIndicator, StyleSheet, Text, View, RefreshControl, TouchableOpacity, FlatList,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { ridesApi } from "@/services/api";
import { useRouter } from "expo-router";
import { ScreenHeader } from "@/components/ScreenHeader";
import { rideStatusKey, rideStatusTone } from "@/utils/rideStatus";

type RideHistoryItem = {
  id?: string;
  _id?: string;
  pickup: string | { name?: string; address?: string; latitude?: number; longitude?: number };
  destination: string | { name?: string; address?: string; latitude?: number; longitude?: number };
  fare: number;
  status?: string;
  rideStatus?: string;
  driverName?: string;
  driverId?: { firstName?: string; lastName?: string };
  createdAt: string;
  passengerRating?: number;
  offeredFare?: number;
};


export default function PassengerRidesScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const t = useT();
  const [activeTab, setActiveTab] = useState<"all" | "completed" | "cancelled">("all");

  // A failed load shows an error with Retry, never an empty "No rides yet".
  const { data: rides = [], isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: ["passenger_rides"],
    queryFn: async () => {
      const res = await ridesApi.getMyRides();
      return res.data?.rides || res.data?.data?.rides || [];
    },
  });
  const bookAgain = (item: RideHistoryItem) => {
    const to = typeof item.destination === "object" ? item.destination : null;
    if (to?.latitude == null || to?.longitude == null) return;
    router.push({ pathname: "/(passenger)", params: { toName: to.name || to.address || "", toLat: String(to.latitude), toLng: String(to.longitude) } } as any);
  };

  const filteredRides = activeTab === "all"
    ? rides
    : rides.filter((r: RideHistoryItem) => (r.rideStatus || r.status) === activeTab);

  const s = styles(colors, isDark);

  const renderRide = ({ item }: { item: RideHistoryItem }) => {
    const status = item.rideStatus || item.status || "requested";
    const tone = rideStatusTone(status);
    const statusColor = tone === "success" ? colors.success : tone === "error" ? colors.error : "#B45309";
    const canRebook = typeof item.destination === "object" && item.destination?.latitude != null && ["completed", "cancelled", "expired"].includes(status);
    const pickup = typeof item.pickup === "string" ? item.pickup : item.pickup?.name || item.pickup?.address || t("myrides.pickup_location");
    const destination = typeof item.destination === "string" ? item.destination : item.destination?.name || item.destination?.address || t("myrides.destination");
    const driverName = item.driverName || [item.driverId?.firstName, item.driverId?.lastName].filter(Boolean).join(" ") || t("myrides.not_assigned");
    const fare = Number(item.fare ?? item.offeredFare ?? 0);
    return <TouchableOpacity accessibilityRole="button" style={s.rideCard} onPress={() => router.push({ pathname: "/(passenger)/ride-details/[id]", params: { id: item._id || item.id || "" } } as any)}>
      <View style={s.rideHeader}>
        <View style={[s.statusBadge, { backgroundColor: `${statusColor}20` }]}> 
          <View style={[s.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[s.statusText, { color: statusColor }]}> 
            {t(rideStatusKey(status))}
          </Text>
        </View>
        <Text style={s.rideDate}>
          {new Date(item.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </Text>
      </View>

      <View style={s.routeContainer}>
        <View style={s.routeIcons}>
          <View style={[s.routeDot, { backgroundColor: colors.primary }]} />
          <View style={s.routeLine} />
          <View style={[s.routeDot, { backgroundColor: "#10B981" }]} />
        </View>
        <View style={s.routeTexts}>
          <Text style={s.routeText} numberOfLines={1}>{pickup}</Text>
          <Text style={[s.routeText, { marginTop: 16 }]} numberOfLines={1}>{destination}</Text>
        </View>
      </View>

      <View style={s.rideFooter}>
        <View style={s.driverInfo}>
          <Feather name="user" size={14} color={colors.textSecondary} />
          <Text style={s.driverText}>{driverName}</Text>
        </View>
        <Text style={s.fareText}>{fare.toLocaleString()} RWF</Text>
      </View>

      {canRebook ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t("ux.book_again")}: ${destination}`} onPress={() => bookAgain(item)} style={s.rebook}>
          <Feather name="repeat" size={15} color={colors.primary} />
          <Text style={s.rebookText}>{t("ux.book_again")}</Text>
        </TouchableOpacity>
      ) : null}
      {!!item.passengerRating && (
        <View style={s.ratingRow}>
          {[1, 2, 3, 4, 5].map((star) => (
            <Feather
              key={star}
              name="star"
              size={14}
              color={star <= item.passengerRating! ? "#FFD700" : colors.border}
            />
          ))}
        </View>
      )}
    </TouchableOpacity>;
  };

  const tabs = [
    { key: "all" as const, label: t("myrides.all") },
    { key: "completed" as const, label: t("myrides.completed") },
    { key: "cancelled" as const, label: t("myrides.cancelled") },
  ];

  return (
    <View style={s.container}>
      <View style={{ paddingHorizontal: 16 }}><ScreenHeader title={t("myrides.title")} /></View>

      <View style={s.tabBar}>
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab.key }}
            style={[s.tab, activeTab === tab.key && s.tabActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Text style={[s.tabText, activeTab === tab.key && s.tabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filteredRides}
        keyExtractor={(item: RideHistoryItem, index) => item._id || item.id || `ride-${index}`}
        renderItem={renderRide}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: 16 }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={{ marginTop: 60 }} color={colors.primary} />
          ) : isError ? (
            <View style={s.emptyState}>
              <Feather name="wifi-off" size={44} color={colors.textSecondary} />
              <Text style={s.emptyTitle}>{t("ux.history_failed")}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => void refetch()} style={s.retryBtn}><Text style={s.retryText}>{t("drive.retry")}</Text></TouchableOpacity>
            </View>
          ) : (
            <View style={s.emptyState}>
              <Feather name="map" size={48} color={colors.border} />
              <Text style={s.emptyTitle}>{t("myrides.empty")}</Text>
              <Text style={s.emptySubtitle}>{t("myrides.empty_body")}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.replace("/(passenger)" as any)} style={s.retryBtn}><Text style={s.retryText}>{t("ux.book_first_ride")}</Text></TouchableOpacity>
            </View>
          )
        }
      />
    </View>
  );
}

const styles = (colors: any, isDark: boolean) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  title: { fontSize: 24, fontFamily: "Inter_700Bold", color: colors.textPrimary, paddingHorizontal: 16, marginBottom: 16 },
  tabBar: { flexDirection: "row", paddingHorizontal: 16, gap: 8, marginBottom: 16 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" },
  tabActive: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: colors.textSecondary },
  tabTextActive: { color: "#fff" },

  rideCard: { backgroundColor: colors.backgroundCard, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: colors.border },
  rideHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  statusBadge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, gap: 6 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  rideDate: { fontSize: 12, fontFamily: "Inter_500Medium", color: colors.textSecondary },

  routeContainer: { flexDirection: "row", marginBottom: 12 },
  routeIcons: { alignItems: "center", marginRight: 12, paddingTop: 4 },
  routeDot: { width: 8, height: 8, borderRadius: 4 },
  routeLine: { width: 2, height: 20, backgroundColor: colors.border },
  routeTexts: { flex: 1 },
  routeText: { fontSize: 14, fontFamily: "Inter_500Medium", color: colors.textPrimary },

  rideFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  driverInfo: { flexDirection: "row", alignItems: "center", gap: 6 },
  driverText: { fontSize: 13, fontFamily: "Inter_500Medium", color: colors.textSecondary },
  fareText: { fontSize: 16, fontFamily: "Inter_700Bold", color: colors.textPrimary },

  ratingRow: { flexDirection: "row", gap: 4, marginTop: 8 },
  rebook: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: colors.primary },
  rebookText: { color: colors.primary, fontFamily: "Inter_700Bold", fontSize: 14 },
  retryBtn: { marginTop: 16, minHeight: 46, paddingHorizontal: 22, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  retryText: { color: "#fff", fontFamily: "Inter_700Bold" },

  emptyState: { alignItems: "center", paddingTop: 60 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: colors.textPrimary, marginTop: 16 },
  emptySubtitle: { fontSize: 14, fontFamily: "Inter_500Medium", color: colors.textSecondary, marginTop: 4 },
});
