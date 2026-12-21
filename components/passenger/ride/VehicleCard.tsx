import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { realtimeApi, type NearbyVehicle } from "@/services/api";

type Props = { driverId: string; onClose: () => void };

/** Shown when a passenger taps a car or moto on the map: the vehicle and its rating, never who drives it. */
export function VehicleCard({ driverId, onClose }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const [vehicle, setVehicle] = useState<NearbyVehicle | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setVehicle(null);
    setError("");
    realtimeApi.getNearbyVehicle(driverId)
      .then((res) => { if (active) setVehicle(res.data.data); })
      .catch((e) => { if (active) setError(e?.response?.status === 404 ? t("ux.vehicle_gone") : t("ux.vehicle_failed")); });
    return () => { active = false; };
  }, [driverId]);

  const s = styles(colors);
  const isCar = vehicle?.vehicleType === "car";
  const title = vehicle?.name || (vehicle?.vehicleType ? t(isCar ? "ux.vehicle_car" : "ux.vehicle_moto") : t("ux.vehicle"));
  const facts: Array<{ icon: React.ComponentProps<typeof Feather>["name"]; text: string }> = vehicle ? [
    ...(vehicle.name && vehicle.vehicleType ? [{ icon: "truck" as const, text: t(isCar ? "ux.vehicle_car" : "ux.vehicle_moto") }] : []),
    ...(vehicle.category ? [{ icon: "briefcase" as const, text: t(vehicle.category === "private" ? "ux.vehicle_private" : "ux.vehicle_public") }] : []),
    ...(vehicle.powertrain ? [{ icon: "zap" as const, text: t(`ux.power_${vehicle.powertrain}`) }] : []),
    ...(vehicle.color ? [{ icon: "droplet" as const, text: vehicle.color }] : []),
  ] : [];

  return (
    <View accessibilityViewIsModal style={s.card}>
      <View style={s.head}>
        <View style={[s.icon, { backgroundColor: isCar ? "#2563eb" : "#111827", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" }]}>
          <MaterialCommunityIcons name={isCar ? "car" : "motorbike"} size={24} color="#fff" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.sub}>{t("ux.vehicle_nearby")}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.close")} onPress={onClose} style={s.close} hitSlop={8}>
          <Feather name="x" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
      {error ? <Text style={s.sub}>{error}</Text> : !vehicle ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 8 }} /> : (
        <>
          <View style={s.rating}>
            <Feather name="star" size={16} color="#f59e0b" />
            <Text style={s.ratingText}>
              {vehicle.rating != null ? t("ux.vehicle_rating", { rating: vehicle.rating.toFixed(1), count: String(vehicle.ratingCount) }) : t("ux.vehicle_new")}
            </Text>
            <Text style={s.sub}>· {t("ux.trips_count", { count: String(vehicle.trips) })}</Text>
          </View>
          <View style={s.facts}>
            {facts.map((f) => (
              <View key={f.text} style={s.fact}><Feather name={f.icon} size={13} color={colors.primary} /><Text style={s.factText}>{f.text}</Text></View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = (c: any) => StyleSheet.create({
  card: { backgroundColor: c.backgroundCard, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  title: { color: c.textPrimary, fontFamily: "Inter_700Bold", fontSize: 17 },
  sub: { color: c.textSecondary, fontFamily: "Inter_400Regular", fontSize: 13 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  rating: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  ratingText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 14 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  fact: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: `${c.primary}14` },
  factText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 13 },
});
