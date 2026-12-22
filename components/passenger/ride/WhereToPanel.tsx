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
type Mode = "destination" | "pickup" | "home" | "work";
type Props = {
  pickup: Place;
  pickupIsGps: boolean;
  near: { latitude: number; longitude: number };
  rideType: "ride" | "parcel";
  walletBalance: number | null;
  onRideType: (t: "ride" | "parcel") => void;
  onPickup: (p: Place | null) => void; // null = back to GPS
  onPickPickupOnMap: () => void;
  onDestination: (p: Place) => void;
  onTopUp: () => void;
  /** No account yet: no saved places, no wallet; "Book a driver you know" asks to sign up. */
  guest?: boolean;
  /** Short confirmation shown by the home screen (e.g. "Saved as Home"). */
  onNotice: (message: string) => void;
  /** Book a driver the passenger knows, by name, plate or phone. */
  onFindDriver?: () => void;
  chosenDriverName?: string | null;
  onClearDriver?: () => void;
};

/** "Where to?" first: destination search with saved + recent places, editable pickup. */
export function WhereToPanel({ guest = false, pickup, pickupIsGps, near, rideType, walletBalance, onRideType, onPickup, onPickPickupOnMap, onDestination, onTopUp, onNotice, onFindDriver, chosenDriverName, onClearDriver }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const [mode, setMode] = useState<Mode>("destination");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const [recent, setRecent] = useState<Place[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const seq = useRef(0);
  const router = useRouter();

  const loadPlaces = () => placesApi.list().then((res) => { setSaved(res.data.data.saved); setRecent(res.data.data.recent); }).catch(() => {});
  useEffect(() => { if (!guest) void loadPlaces(); }, [guest]);

  useEffect(() => {
    const q = query.trim();
    const id = ++seq.current;
    if (q.length < 3) { setResults([]); setBusy(false); setError(""); return; }
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const res = await mapsApi.search(q, near);
        if (id === seq.current) { setResults(res.data.data); setError(res.data.data.length ? "" : t("ux.search_none")); }
      } catch {
        if (id === seq.current) setError(t("ux.search_unavailable"));
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);

  const shortcut = (label: string) => saved.find((p) => p.label.toLowerCase() === label.toLowerCase());

  const choose = async (place: Place) => {
    seq.current++;
    const current = mode;
    setQuery("");
    setResults([]);
    setSearchOpen(false);
    setMode("destination");
    if (current === "pickup") { onPickup(place); return; }
    if (current === "home" || current === "work") {
      const label = current === "home" ? "Home" : "Work";
      // Saved once, then the chip goes straight there. The trip starts either way.
      placesApi.save({ label, name: place.name, latitude: place.latitude, longitude: place.longitude, ...(place.address ? { address: place.address } : {}) })
        .then(() => { onNotice(t("ux.saved_as", { label: t(current === "home" ? "trip.home" : "trip.work") })); void loadPlaces(); })
        .catch(() => onNotice(t("ux.save_place_failed")));
    }
    onDestination(place);
  };
  const openSearch = (next: Mode) => { setMode(next); setQuery(""); setResults([]); setError(""); setSearchOpen(true); };
  const closeSearch = () => { seq.current++; setSearchOpen(false); setQuery(""); setResults([]); setMode("destination"); };

  const searchTitle = mode === "pickup" ? t("trip.search_pickup") : mode === "home" ? t("ux.set_home") : mode === "work" ? t("ux.set_work") : t("trip.where_to");

  return (
    <View style={s.panel}>
      {PARCEL_DELIVERY_ENABLED ? (<View style={[s.row, { gap: 8 }]}>
        {(["ride", "parcel"] as const).map((kind) => (
          <TouchableOpacity key={kind} accessibilityRole="radio" accessibilityState={{ selected: rideType === kind }} onPress={() => onRideType(kind)} style={[s.chip, rideType === kind && s.chipActive]}>
            <Feather name={kind === "ride" ? "navigation" : "package"} size={15} color={rideType === kind ? colors.primary : colors.textSecondary} />
            <Text style={s.chipText}>{t(kind === "ride" ? "trip.ride_mode" : "trip.parcel_mode")}</Text>
          </TouchableOpacity>
        ))}
      </View>) : null}

      <Text accessibilityRole="header" style={s.title}>{t("trip.where_to")}</Text>

      {/* Tapping opens the full-screen search: the field sits at the top, so the keyboard never covers it. */}
      <TouchableOpacity accessibilityRole="search" accessibilityLabel={t("trip.search_destination")} onPress={() => openSearch("destination")} style={[s.inputBox, { minHeight: 54, borderColor: colors.primary, borderWidth: 1.5 }]}>
        <Feather name="search" size={20} color={colors.primary} />
        <Text style={[s.body, { flex: 1, color: colors.textTertiary }]} numberOfLines={1}>{t("trip.search_destination")}</Text>
      </TouchableOpacity>

      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.change_pickup")} onPress={() => openSearch("pickup")} style={[s.row, { paddingVertical: 2 }]}>
        <Feather name="circle" size={12} color={colors.success} />
        <Text style={[s.subtitle, { flex: 1 }]} numberOfLines={1}>{t("trip.from")}: {pickupIsGps ? `${t("trip.current_location")} · ${pickup.name}` : pickup.name}</Text>
        <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>{t("trip.change_pickup")}</Text>
      </TouchableOpacity>

      {/* Book a driver you know: right under the search, where it is easy to find. */}
      {onFindDriver && rideType === "ride" ? (
        chosenDriverName ? (
          <View style={[s.card, s.row, { borderColor: colors.success, borderWidth: 1.5 }]}>
            <View style={[s.iconBubble, { backgroundColor: `${colors.success}1A` }]}><Feather name="user-check" size={16} color={colors.success} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[s.body, { fontFamily: "Inter_700Bold" }]} numberOfLines={1}>{t("fd.booking", { name: chosenDriverName })}</Text>
              <Text style={s.subtitle} numberOfLines={2}>{t("fd.booking_next")}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("fd.remove")} onPress={onClearDriver} hitSlop={8}><Feather name="x" size={18} color={colors.textSecondary} /></TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t("fd.entry_title")}. ${t("fd.entry_body")}`} onPress={onFindDriver} style={[s.card, s.row]}>
            <View style={s.iconBubble}><Feather name="user-check" size={16} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{t("fd.entry_title")}</Text>
              <Text style={s.subtitle} numberOfLines={2}>{t("fd.entry_body")}</Text>
            </View>
            <Feather name="chevron-right" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        )
      ) : null}

      {guest ? null : <View style={[s.row, { flexWrap: "wrap" }]}>
        {(["Home", "Work"] as const).map((label) => {
          const place = shortcut(label);
          const key = label === "Home" ? "home" : "work";
          return (
            <TouchableOpacity key={label} accessibilityRole="button" accessibilityHint={place ? place.name : t(key === "home" ? "ux.set_home" : "ux.set_work")} onPress={() => (place ? void choose(place) : openSearch(key))} style={s.chip}>
              <Feather name={label === "Home" ? "home" : "briefcase"} size={15} color={colors.primary} />
              <Text style={s.chipText}>{place ? t(key === "home" ? "trip.home" : "trip.work") : t(key === "home" ? "ux.add_home" : "ux.add_work")}</Text>
            </TouchableOpacity>
          );
        })}
        {saved.filter((p) => !["home", "work"].includes(p.label.toLowerCase())).map((p) => (
          <TouchableOpacity key={p._id} accessibilityRole="button" onPress={() => void choose(p)} style={s.chip}><Feather name="star" size={15} color={colors.primary} /><Text style={s.chipText}>{p.label}</Text></TouchableOpacity>
        ))}
      </View>}

      {recent.length ? <Text style={s.label}>{t("trip.recent")}</Text> : null}
      {recent.slice(0, 3).map((place, i) => (
        <TouchableOpacity key={`recent-${i}`} accessibilityRole="button" style={s.listItem} onPress={() => void choose(place)}>
          <View style={s.iconBubble}><Feather name="clock" size={16} color={colors.primary} /></View>
          <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{place.name}</Text>
        </TouchableOpacity>
      ))}
      <Text style={s.subtitle}>{t("trip.tap_map_hint")}</Text>

      {/* Wallet: always visible to signed-in passengers, with a nudge to add money for cash-free rides. */}
      {guest ? null : <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t("ux.wallet")} ${walletBalance == null ? "" : `${walletBalance.toLocaleString()} RWF`}`} onPress={onTopUp} style={[s.card, s.row]}>
        <View style={s.iconBubble}><Feather name="credit-card" size={16} color={colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.body}>{t("ux.wallet")} · <Text style={{ fontFamily: "Inter_700Bold" }}>{walletBalance == null ? "—" : `${walletBalance.toLocaleString()} RWF`}</Text></Text>
          <Text style={s.subtitle} numberOfLines={2}>{walletBalance ? t("ux.wallet_ready") : t("ux.wallet_empty_hint")}</Text>
        </View>
        <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold" }}>{t("ux.add_money")}</Text>
      </TouchableOpacity>}

      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t("move.entry_title")} ${t("move.entry_body")}`} onPress={() => router.push("/move" as any)} style={[s.card, s.row, { padding: 10 }]}>
        <Image source={TRUCK_PHOTOS.small} style={{ width: 72, height: 48, borderRadius: 10 }} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{t("move.entry_title")} · {t("move.brand")}</Text>
          <Text style={s.subtitle} numberOfLines={2}>{t("move.entry_body")}</Text>
        </View>
        <Feather name="chevron-right" size={20} color={colors.textSecondary} />
      </TouchableOpacity>

      <Modal visible={searchOpen} animationType="slide" onRequestClose={closeSearch} statusBarTranslucent>
        <View style={{ flex: 1, backgroundColor: colors.backgroundCard, paddingTop: insets.top + 8 }}>
          <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, gap: 10 }}>
            <View style={[s.row, { gap: 8 }]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.cancel")} onPress={closeSearch} style={{ padding: 6 }}>
                <Feather name="arrow-left" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text accessibilityRole="header" style={[s.title, { flex: 1 }]}>{searchTitle}</Text>
            </View>
            {mode === "destination" ? (
              <View style={[s.row, { gap: 10, paddingHorizontal: 4 }]}>
                <Feather name="circle" size={12} color={colors.success} />
                <Text style={[s.subtitle, { flex: 1 }]} numberOfLines={1}>{t("trip.from")}: {pickupIsGps ? t("trip.current_location") : pickup.name}</Text>
              </View>
            ) : null}
            <View style={s.inputBox}>
              <Feather name="search" size={18} color={colors.primary} />
              <TextInput
                style={s.input}
                value={query}
                onChangeText={setQuery}
                autoFocus
                placeholder={t(mode === "pickup" ? "trip.search_pickup" : "trip.search_destination")}
                placeholderTextColor={colors.textTertiary}
                returnKeyType="search"
                accessibilityLabel={searchTitle}
              />
              {busy ? <ActivityIndicator size="small" color={colors.primary} /> : query ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.clear_search")} onPress={() => setQuery("")}><Feather name="x" size={18} color={colors.textSecondary} /></TouchableOpacity>
              ) : null}
            </View>
          </View>
          {/* Results start right under the field and scroll above the keyboard. */}
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }} contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 24 }}>
            {mode === "pickup" ? (
              <>
                {!pickupIsGps ? (
                  <TouchableOpacity accessibilityRole="button" onPress={() => { onPickup(null); closeSearch(); }} style={s.listItem}>
                    <View style={s.iconBubble}><Feather name="crosshair" size={16} color={colors.primary} /></View>
                    <Text style={[s.body, { flex: 1, color: colors.primary }]}>{t("trip.current_location")}</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity accessibilityRole="button" onPress={() => { closeSearch(); onPickPickupOnMap(); }} style={s.listItem}>
                  <View style={s.iconBubble}><Feather name="map-pin" size={16} color={colors.primary} /></View>
                  <Text style={[s.body, { flex: 1, color: colors.primary }]}>{t("ux.pickup_on_map")}</Text>
                </TouchableOpacity>
              </>
            ) : null}
            {error ? <Text accessibilityRole="alert" style={[s.error, { marginVertical: 8 }]}>{error}</Text> : null}
            {results.map((place, i) => (
              <TouchableOpacity key={`${place.latitude},${place.longitude},${i}`} style={s.listItem} onPress={() => void choose(place)} accessibilityRole="button">
                <View style={s.iconBubble}><Feather name="map-pin" size={16} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.body} numberOfLines={1}>{place.name}</Text>
                  {place.address ? <Text style={s.subtitle} numberOfLines={1}>{place.address}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
            {!query.trim() && mode !== "home" && mode !== "work" ? [...saved, ...recent].map((place, i) => (
              <TouchableOpacity key={`quick-${i}`} style={s.listItem} onPress={() => void choose(place)} accessibilityRole="button">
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
