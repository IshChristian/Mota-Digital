import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Modal, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { ridesApi, type DriverSearchResult } from "@/services/api";
import { rideStyles } from "./rideStyles";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The passenger chose this driver: the next request goes to them first. */
  onBook: (driver: DriverSearchResult) => void;
};

/** Book a driver you know: search by name, plate number or full phone number. */
export function FindDriverSheet({ visible, onClose, onBook }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DriverSearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const seq = useRef(0);

  useEffect(() => { if (!visible) { setQuery(""); setResults([]); setMessage(""); } }, [visible]);
  useEffect(() => {
    const q = query.trim();
    const id = ++seq.current;
    if (q.length < 3) { setResults([]); setBusy(false); setMessage(""); return; }
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const res = await ridesApi.searchDrivers(q);
        if (id !== seq.current) return;
        setResults(res.data.data);
        setMessage(res.data.hint === "full_phone" ? t("fd.full_phone") : res.data.data.length ? "" : t("fd.none"));
      } catch {
        if (id === seq.current) { setResults([]); setMessage(t("fd.failed")); }
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  const statusColor = (st: DriverSearchResult["status"]) => (st === "available" ? colors.success : st === "busy" ? "#B45309" : colors.textTertiary);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.backgroundCard, paddingTop: insets.top + 8 }}>
        <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, gap: 10, flex: 1 }}>
          <View style={[s.row, { gap: 8 }]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.close")} onPress={onClose} style={{ padding: 6 }}>
              <Feather name="arrow-left" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
            <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>{t("fd.title")}</Text>
          </View>
          <Text style={s.subtitle}>{t("fd.body")}</Text>
          <View style={[s.inputBox, { borderColor: colors.primary, borderWidth: 1.5 }]}>
            <Feather name="search" size={20} color={colors.primary} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={t("fd.placeholder")}
              placeholderTextColor={colors.textTertiary}
              style={s.input}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel={t("fd.placeholder")}
            />
            {busy ? <ActivityIndicator color={colors.primary} /> : query ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("fd.clear")} onPress={() => setQuery("")} hitSlop={8}><Feather name="x" size={18} color={colors.textSecondary} /></TouchableOpacity>
            ) : null}
          </View>
          {message ? <Text accessibilityLiveRegion="polite" style={s.subtitle}>{message}</Text> : null}
          <FlatList
            data={results}
            keyExtractor={(d) => d.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 10, paddingBottom: insets.bottom + 24 }}
            ListEmptyComponent={!query.trim() ? (
              <View style={{ gap: 8, paddingTop: 8 }}>
                {["fd.tip_name", "fd.tip_plate", "fd.tip_phone"].map((key) => (
                  <View key={key} style={[s.row, { gap: 10 }]}>
                    <Feather name="check" size={16} color={colors.success} />
                    <Text style={[s.subtitle, { flex: 1 }]}>{t(key)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            renderItem={({ item }) => {
              const isCar = item.vehicleType === "car";
              const canBook = item.status === "available";
              const details = [
                item.vehicleName || t(isCar ? "ux.vehicle_car" : "ux.vehicle_moto"),
                item.vehicleColor,
                item.plate,
              ].filter(Boolean).join(" · ");
              return (
                <View style={[s.card, { gap: 10 }]}>
                  <View style={[s.row, { gap: 12 }]}>
                    <View style={{ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: isCar ? "#2563eb" : "#111827" }}>
                      <MaterialCommunityIcons name={isCar ? "car" : "motorbike"} size={24} color="#fff" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[s.body, { fontFamily: "Inter_700Bold" }]} numberOfLines={1}>{item.name}</Text>
                      <Text style={s.subtitle} numberOfLines={1}>{details}</Text>
                      <View style={[s.row, { gap: 6, marginTop: 2 }]}>
                        <Feather name="star" size={13} color="#f59e0b" />
                        <Text style={s.subtitle}>
                          {item.rating != null ? t("ux.vehicle_rating", { rating: item.rating.toFixed(1), count: String(item.ratingCount) }) : t("ux.vehicle_new")} · {t("ux.trips_count", { count: String(item.trips) })}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <View style={[s.row, { gap: 10 }]}>
                    <View style={[s.row, { gap: 6, flex: 1 }]}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor(item.status) }} />
                      <Text style={[s.subtitle, { flex: 1 }]} numberOfLines={2}>{t(`fd.status_${item.status}`)}</Text>
                    </View>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={t("fd.book_name", { name: item.name })}
                      accessibilityState={{ disabled: !canBook }}
                      disabled={!canBook}
                      onPress={() => onBook(item)}
                      style={[s.primaryBtn, { paddingHorizontal: 22, minHeight: 44 }, !canBook && { opacity: 0.45 }]}
                    >
                      <Text style={s.primaryText}>{t("fd.book")}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}
