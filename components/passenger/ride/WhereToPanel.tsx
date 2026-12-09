import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Image, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { mapsApi, placesApi, type Place } from "@/services/api";
import { rideStyles } from "./rideStyles";
import { PARCEL_DELIVERY_ENABLED } from "@/constants/features";
import { TRUCK_PHOTOS } from "@/constants/moving";

type SavedPlace = Place & { _id: string; label: string };
type Props = {
  pickup: Place;
  pickupIsGps: boolean;
  near: { latitude: number; longitude: number };
  rideType: "ride" | "parcel";
  onRideType: (t: "ride" | "parcel") => void;
  onPickup: (p: Place | null) => void; // null = back to GPS
  onDestination: (p: Place) => void;
};

/** "Where to?" first: destination search with saved + recent places, editable pickup. */
export function WhereToPanel({ pickup, pickupIsGps, near, rideType, onRideType, onPickup, onDestination }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const [editing, setEditing] = useState<"destination" | "pickup">("destination");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [recent, setRecent] = useState<Place[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const seq = useRef(0);

  useEffect(() => {
    placesApi.list().then((res) => { setSaved(res.data.data.saved); setRecent(res.data.data.recent); }).catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim();
    const id = ++seq.current;
    if (q.length < 3) { setResults([]); setBusy(false); setError(""); return; }
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const res = await mapsApi.search(q, near);
        if (id === seq.current) { setResults(res.data.data); setError(res.data.data.length ? "" : "No places found. Try another name, or tap the map."); }
      } catch (e: any) {
        if (id === seq.current) setError(e?.response?.data?.message || "Search is unavailable. Tap the map instead.");
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (place: Place) => {
    seq.current++;
    setQuery("");
    setResults([]);
    setSearchOpen(false);
    if (editing === "pickup") { onPickup(place); setEditing("destination"); }
    else onDestination(place);
  };
  const openSearch = (mode: "destination" | "pickup") => { setEditing(mode); setQuery(""); setResults([]); setError(""); setSearchOpen(true); };
  const closeSearch = () => { seq.current++; setSearchOpen(false); setQuery(""); setResults([]); setEditing("destination"); };

  const router = useRouter();
  const shortcut = (label: string) => saved.find((p) => p.label.toLowerCase() === label.toLowerCase());

  return (
    <View style={s.panel}>
      {PARCEL_DELIVERY_ENABLED ? (<View style={[s.row, { gap: 8 }]}>
        {(["ride", "parcel"] as const).map((mode) => (
          <TouchableOpacity key={mode} accessibilityRole="radio" accessibilityState={{ selected: rideType === mode }} onPress={() => onRideType(mode)} style={[s.chip, rideType === mode && s.chipActive]}>
            <Feather name={mode === "ride" ? "navigation" : "package"} size={15} color={rideType === mode ? colors.primary : colors.textSecondary} />
            <Text style={s.chipText}>{t(mode === "ride" ? "trip.ride_mode" : "trip.parcel_mode")}</Text>
          </TouchableOpacity>
        ))}
      </View>) : null}

      <Text style={s.title}>{t("trip.where_to")}</Text>

      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.change_pickup")} onPress={() => openSearch("pickup")} style={[s.card, s.row]}>
        <View style={[s.iconBubble, { backgroundColor: `${colors.success}22` }]}><Feather name="circle" size={14} color={colors.success} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.subtitle}>{t("trip.from")}</Text>
          <Text style={s.body} numberOfLines={1}>{pickupIsGps ? `${t("trip.current_location")} · ${pickup.name}` : pickup.name}</Text>
        </View>
        <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>{t("trip.change_pickup")}</Text>
      </TouchableOpacity>

      {/* Tapping opens the full-screen search: the field sits at the top, so the keyboard never covers it. */}
      <TouchableOpacity accessibilityRole="search" accessibilityLabel={t("trip.search_destination")} onPress={() => openSearch("destination")} style={[s.inputBox, { minHeight: 50 }]}>
        <Feather name="search" size={18} color={colors.primary} />
        <Text style={[s.body, { flex: 1, color: colors.textTertiary }]} numberOfLines={1}>{t("trip.search_destination")}</Text>
      </TouchableOpacity>
      <Text style={s.subtitle}>{t("trip.tap_map_hint")}</Text>

      {editing === "destination" ? (
        <>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {(["Home", "Work"] as const).map((label) => {
              const place = shortcut(label);
              return (
                <TouchableOpacity key={label} disabled={!place} onPress={() => place && choose(place)} style={[s.chip, !place && { opacity: 0.5 }]} accessibilityHint={place ? undefined : "Save this place from the ride summary to use it here"}>
                  <Feather name={label === "Home" ? "home" : "briefcase"} size={15} color={colors.primary} />
                  <Text style={s.chipText}>{t(label === "Home" ? "trip.home" : "trip.work")}</Text>
                </TouchableOpacity>
              );
            })}
            {saved.filter((p) => !["home", "work"].includes(p.label.toLowerCase())).map((p) => (
              <TouchableOpacity key={p._id} onPress={() => choose(p)} style={s.chip}><Feather name="star" size={15} color={colors.primary} /><Text style={s.chipText}>{p.label}</Text></TouchableOpacity>
            ))}
          </View>
          {recent.length ? <Text style={s.label}>{t("trip.recent")}</Text> : null}
          {recent.map((place, i) => (
            <TouchableOpacity key={`recent-${i}`} style={s.listItem} onPress={() => choose(place)}>
              <View style={s.iconBubble}><Feather name="clock" size={16} color={colors.primary} /></View>
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{place.name}</Text>
            </TouchableOpacity>
          ))}
        </>
      ) : null}

      {!query && editing === "destination" ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t("move.entry_title")} ${t("move.entry_body")}`} onPress={() => router.push("/move" as any)} style={[s.card, s.row, { padding: 10 }]}>
          <Image source={TRUCK_PHOTOS.small} style={{ width: 72, height: 48, borderRadius: 10 }} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1 }}>
            <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{t("move.entry_title")} · {t("move.brand")}</Text>
            <Text style={s.subtitle} numberOfLines={2}>{t("move.entry_body")}</Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}

      <Modal visible={searchOpen} animationType="slide" onRequestClose={closeSearch} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: colors.backgroundCard, paddingTop: insets.top + 8 }}>
          <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, gap: 10 }}>
            <View style={[s.row, { gap: 8 }]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.cancel")} onPress={closeSearch} style={{ padding: 6 }}>
                <Feather name="arrow-left" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[s.title, { flex: 1 }]}>{t(editing === "pickup" ? "trip.search_pickup" : "trip.where_to")}</Text>
            </View>
            <View style={[s.row, { gap: 10, paddingHorizontal: 4 }]}>
              <Feather name="circle" size={12} color={colors.success} />
              <Text style={[s.subtitle, { flex: 1 }]} numberOfLines={1}>{t("trip.from")}: {pickupIsGps ? t("trip.current_location") : pickup.name}</Text>
            </View>
            <View style={s.inputBox}>
              <Feather name="search" size={18} color={colors.primary} />
              <TextInput
                style={s.input}
                value={query}
                onChangeText={setQuery}
                autoFocus
                placeholder={t(editing === "pickup" ? "trip.search_pickup" : "trip.search_destination")}
                placeholderTextColor={colors.textTertiary}
                returnKeyType="search"
                accessibilityLabel={t(editing === "pickup" ? "trip.search_pickup" : "trip.search_destination")}
              />
              {busy ? <ActivityIndicator size="small" color={colors.primary} /> : query ? (
                <TouchableOpacity accessibilityLabel="Clear search" onPress={() => setQuery("")}><Feather name="x" size={18} color={colors.textSecondary} /></TouchableOpacity>
              ) : null}
            </View>
          </View>
          {/* Results start right under the field and scroll above the keyboard. */}
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }} contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 24 }}>
            {editing === "pickup" && !pickupIsGps ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => { onPickup(null); closeSearch(); }} style={s.listItem}>
                <View style={s.iconBubble}><Feather name="crosshair" size={16} color={colors.primary} /></View>
                <Text style={[s.body, { flex: 1, color: colors.primary }]}>{t("trip.current_location")}</Text>
              </TouchableOpacity>
            ) : null}
            {error ? <Text style={[s.error, { marginVertical: 8 }]}>{error}</Text> : null}
            {results.map((place, i) => (
              <TouchableOpacity key={`${place.latitude},${place.longitude},${i}`} style={s.listItem} onPress={() => choose(place)} accessibilityRole="button">
                <View style={s.iconBubble}><Feather name="map-pin" size={16} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.body} numberOfLines={1}>{place.name}</Text>
                  {place.address ? <Text style={s.subtitle} numberOfLines={1}>{place.address}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
            {!query.trim() ? [...saved, ...recent].map((place, i) => (
              <TouchableOpacity key={`quick-${i}`} style={s.listItem} onPress={() => choose(place)} accessibilityRole="button">
                <View style={s.iconBubble}><Feather name={"label" in place ? "star" : "clock"} size={16} color={colors.primary} /></View>
                <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{"label" in place ? `${(place as SavedPlace).label} · ${place.name}` : place.name}</Text>
              </TouchableOpacity>
            )) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
