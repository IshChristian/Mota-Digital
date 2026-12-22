import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import DateTimePicker from "@/components/ui/DateTimePicker";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import type { FareOption, ParcelDetails, PaymentMethod, VehicleType } from "@/services/api";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { rideStyles } from "./rideStyles";

export type TripChoice = {
  vehicleType: VehicleType;
  offer: number;
  passengers: number;
  paymentMethod: PaymentMethod;
  scheduledAt: Date | null;
  parcel?: ParcelDetails;
};

type Props = {
  destinationName: string;
  pickupName: string;
  rideType: "ride" | "parcel";
  options: FareOption[] | null;
  optionsError: string;
  walletBalance: number | null;
  preferredPayment?: "cash" | "wallet";
  submitting: boolean;
  /** A refusal from the server for the last request (shown above the button). */
  submitError?: string;
  onBack: () => void;
  onChangePickup: () => void;
  onTopUp: () => void;
  onSubmit: (choice: TripChoice) => void;
  /** Booking one driver the passenger chose: only their vehicle type is offered. */
  chosenDriver?: { name: string; vehicleType: VehicleType } | null;
  onClearDriver?: () => void;
  /** The vehicle picked before signing up, put back after sign-up. */
  initialVehicleType?: VehicleType;
  /** No account yet: Request opens sign-up, and there is no wallet to pay from. */
  guest?: boolean;
};

const MAX_PASSENGERS: Record<VehicleType, number> = { motor: 1, car: 4 };
const STEP = 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const rwf = (n: number) => `${Math.round(n).toLocaleString()} RWF`;

/** Choose a ride: vehicle, price, payment (cash or wallet), now or later. Kept short so Request stays in reach. */
export function TripOptionsPanel({ destinationName, pickupName, rideType, options: allOptions, optionsError, walletBalance, preferredPayment = "cash", submitting, submitError, onBack, onChangePickup, onTopUp, onSubmit, chosenDriver, onClearDriver, initialVehicleType, guest = false }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const options = chosenDriver && allOptions ? allOptions.filter((o) => o.vehicleType === chosenDriver.vehicleType) : allOptions;
  const [vehicleType, setVehicleType] = useState<VehicleType>(chosenDriver?.vehicleType ?? initialVehicleType ?? "motor");
  useEffect(() => { if (chosenDriver) setVehicleType(chosenDriver.vehicleType); }, [chosenDriver?.vehicleType]);
  const option = options?.find((o) => o.vehicleType === vehicleType);
  const [offer, setOffer] = useState(0);
  const [offerText, setOfferText] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [payment, setPayment] = useState<"cash" | "wallet">(preferredPayment);
  const [scheduled, setScheduled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(() => new Date(Date.now() + 60 * 60_000));
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [parcel, setParcel] = useState<ParcelDetails>({ recipientName: "", recipientPhone: "", description: "", size: "small" });
  const [error, setError] = useState("");

  // Start at the suggested fare when a vehicle is picked. Once the passenger has typed or
  // stepped their own price, a refreshed quote never overwrites it (it is only kept inside
  // the new allowed range, and never while they are typing).
  const edited = useRef(false);
  const typing = useRef(false);
  useEffect(() => { edited.current = false; }, [vehicleType]);
  useEffect(() => {
    if (!option || typing.current) return;
    const next = edited.current ? clamp(offer, option.minimumFare, option.maximumFare) : option.suggestedFare;
    setOffer(next);
    setOfferText(String(next));
  }, [option?.suggestedFare, option?.minimumFare, option?.maximumFare, vehicleType]);
  useEffect(() => { setPassengers((p) => clamp(p, 1, MAX_PASSENGERS[vehicleType])); }, [vehicleType]);
  useEffect(() => { if (vehicleType === "motor" && parcel.size === "large") setParcel((p) => ({ ...p, size: "medium" })); }, [vehicleType]);
  useEffect(() => { setError(""); }, [payment, vehicleType, scheduled]);

  const typedOffer = () => {
    if (!option) return 0;
    const typed = Number.parseInt(offerText.replace(/\D/g, ""), 10);
    // The price on screen (e.g. the suggested 1,641) is what they request; only a newly typed
    // amount is rounded to the nearest 100.
    if (typed === offer) return clamp(offer, option.minimumFare, option.maximumFare);
    return clamp(Number.isFinite(typed) ? Math.round(typed / STEP) * STEP : option.suggestedFare, option.minimumFare, option.maximumFare);
  };
  const commitOfferText = () => {
    typing.current = false;
    if (!option) return;
    edited.current = true;
    const next = typedOffer();
    setOffer(next);
    setOfferText(String(next));
  };
  const step = (delta: number) => {
    if (!option) return;
    edited.current = true;
    const next = clamp(offer + delta, option.minimumFare, option.maximumFare);
    setOffer(next);
    setOfferText(String(next));
  };

  // Pressing Request straight after typing uses the typed amount, not the last committed one.
  const price = option ? typedOffer() : 0;
  const walletShort = payment === "wallet" && walletBalance != null && walletBalance < price;

  const submit = () => {
    setError("");
    if (!option) return;
    if (walletShort) { setError(t("ux.wallet_short", { balance: (walletBalance ?? 0).toLocaleString() })); return; }
    if (scheduled && scheduledAt.getTime() < Date.now() + 20 * 60_000) { setError(t("ux.schedule_min")); return; }
    if (rideType === "parcel" && (!parcel.recipientName.trim() || !parcel.recipientPhone)) { setError(t("ux.parcel_recipient_required")); return; }
    onSubmit({ vehicleType, offer: price, passengers, paymentMethod: payment, scheduledAt: scheduled ? scheduledAt : null, parcel: rideType === "parcel" ? parcel : undefined });
  };

  const shownError = error || submitError;

  return (
    <View style={s.panel}>
      <View style={s.row}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.back_to_destination")} onPress={onBack} style={s.stepBtn}><Feather name="arrow-left" size={20} color={colors.textPrimary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.subtitle}>{rideType === "parcel" ? t("trip.send_parcel") : t("trip.choose_option")}</Text>
          <Text style={s.title} numberOfLines={1}>{destinationName}</Text>
        </View>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.change_pickup")} onPress={onChangePickup} style={[s.row, { gap: 8 }]}>
        <Feather name="circle" size={12} color={colors.success} />
        <Text style={[s.subtitle, { flex: 1 }]} numberOfLines={1}>{t("trip.from")}: {pickupName}</Text>
        <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>{t("trip.change_pickup")}</Text>
      </TouchableOpacity>

      {chosenDriver ? (
        <View style={[s.card, s.row, { borderColor: colors.success, borderWidth: 1.5 }]}>
          <Feather name="user-check" size={18} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={[s.body, { fontFamily: "Inter_700Bold" }]} numberOfLines={1}>{t("fd.booking", { name: chosenDriver.name })}</Text>
            <Text style={s.subtitle}>{t("fd.only_them")}</Text>
          </View>
          {onClearDriver ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("fd.remove")} onPress={onClearDriver} hitSlop={8}><Feather name="x" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}
        </View>
      ) : null}

      {!options && !optionsError ? (
        <View style={[s.row, { justifyContent: "center", padding: 20 }]}><ActivityIndicator color={colors.primary} /><Text style={s.subtitle}>{t("ux.getting_prices")}</Text></View>
      ) : null}
      {optionsError ? <Text accessibilityRole="alert" style={s.error}>{optionsError}</Text> : null}

      {options?.map((o) => {
        const selected = o.vehicleType === vehicleType;
        return (
          <TouchableOpacity key={o.vehicleType} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => setVehicleType(o.vehicleType)} style={[s.card, s.row, selected && { borderColor: colors.primary, borderWidth: 2, backgroundColor: `${colors.primary}0D` }]}>
            <View style={s.iconBubble}><MaterialCommunityIcons name={o.vehicleType === "car" ? "car" : "motorbike"} size={22} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{t(o.vehicleType === "car" ? "trip.car" : "trip.moto")}</Text>
              <Text style={s.subtitle}>{t(o.vehicleType === "car" ? "trip.car_desc" : "trip.moto_desc")} · {t("trip.min_away", { min: String(o.durationMinutes) })}</Text>
            </View>
            <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{rwf(o.suggestedFare)}</Text>
          </TouchableOpacity>
        );
      })}
      {option?.routeSource === "estimate" ? <Text style={s.subtitle}>{t("trip.estimate_note")}</Text> : null}

      {option ? (
        <View style={s.card}>
          <Text style={s.label}>{t("ux.your_price")}</Text>
          <View style={[s.row, { justifyContent: "space-between", marginTop: 6 }]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.lower_price")} disabled={offer <= option.minimumFare} onPress={() => step(-STEP)} style={[s.stepBtn, offer <= option.minimumFare && { opacity: 0.4 }]}><Feather name="minus" size={20} color={colors.primary} /></TouchableOpacity>
            <View style={[s.row, { flex: 1, minWidth: 0, justifyContent: "center" }]}>
              <TextInput accessibilityLabel={t("ux.your_price")} value={offerText} onFocus={() => { typing.current = true; }} onChangeText={(v) => { typing.current = true; edited.current = true; setOfferText(v.replace(/\D/g, "")); }} onBlur={commitOfferText} onSubmitEditing={commitOfferText} keyboardType="number-pad" style={{ fontSize: 28, fontFamily: "Inter_700Bold", color: colors.textPrimary, width: 110, minWidth: 0, textAlign: "center" }} />
              <Text style={s.subtitle}>RWF</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.raise_price")} disabled={offer >= option.maximumFare} onPress={() => step(STEP)} style={[s.stepBtn, offer >= option.maximumFare && { opacity: 0.4 }]}><Feather name="plus" size={20} color={colors.primary} /></TouchableOpacity>
          </View>
          <Text style={[s.subtitle, { textAlign: "center", marginTop: 6 }]}>
            {price < option.suggestedFare ? t("ux.price_low_hint") : t("ux.price_hint", { fare: option.suggestedFare.toLocaleString() })}
          </Text>
          <Text style={[s.subtitle, { textAlign: "center", fontSize: 12, marginTop: 2 }]}>{t("trip.fare_range", { min: option.minimumFare.toLocaleString(), max: option.maximumFare.toLocaleString() })}</Text>
        </View>
      ) : null}

      {rideType === "ride" && vehicleType === "car" ? (
        <View style={[s.card, s.row, { justifyContent: "space-between" }]}>
          <Text style={s.body}>{t("trip.passengers")}</Text>
          <View style={s.row}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.fewer_passengers")} disabled={passengers <= 1} onPress={() => setPassengers(passengers - 1)} style={[s.stepBtn, passengers <= 1 && { opacity: 0.4 }]}><Feather name="minus" size={18} color={colors.primary} /></TouchableOpacity>
            <Text style={[s.body, { minWidth: 24, textAlign: "center" }]}>{passengers}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.more_passengers")} disabled={passengers >= MAX_PASSENGERS.car} onPress={() => setPassengers(passengers + 1)} style={[s.stepBtn, passengers >= MAX_PASSENGERS.car && { opacity: 0.4 }]}><Feather name="plus" size={18} color={colors.primary} /></TouchableOpacity>
          </View>
        </View>
      ) : null}

      {rideType === "parcel" ? (
        <View style={[s.card, { gap: 10 }]}>
          <View style={s.inputBox}><TextInput style={s.input} value={parcel.recipientName} onChangeText={(v) => setParcel({ ...parcel, recipientName: v })} placeholder={t("trip.recipient_name")} placeholderTextColor={colors.textTertiary} /></View>
          <RwandaPhoneInput value={parcel.recipientPhone} onChangeText={(v: string) => setParcel({ ...parcel, recipientPhone: v })} accessibilityLabel={t("trip.recipient_phone")} />
          <View style={s.inputBox}><TextInput style={s.input} value={parcel.description} maxLength={200} onChangeText={(v) => setParcel({ ...parcel, description: v })} placeholder={t("trip.parcel_desc")} placeholderTextColor={colors.textTertiary} /></View>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {(["small", "medium", "large"] as const).map((size) => {
              const disabled = size === "large" && vehicleType === "motor";
              return <TouchableOpacity key={size} accessibilityRole="radio" accessibilityState={{ selected: parcel.size === size, disabled }} disabled={disabled} onPress={() => setParcel({ ...parcel, size })} style={[s.chip, parcel.size === size && s.chipActive, disabled && { opacity: 0.4 }]}><Text style={s.chipText}>{t(`trip.${size}`)}</Text></TouchableOpacity>;
            })}
          </View>
          <Text style={s.subtitle}>{t("trip.parcel_code_note")}</Text>
        </View>
      ) : null}

      <Text style={s.label}>{t("trip.payment")}</Text>
      <View style={s.row}>
        {(guest ? (["cash"] as const) : (["cash", "wallet"] as const)).map((m) => (
          <TouchableOpacity key={m} accessibilityRole="radio" accessibilityState={{ selected: payment === m }} onPress={() => setPayment(m)} style={[s.card, { flex: 1, paddingVertical: 12, gap: 2 }, payment === m && { borderColor: colors.primary, borderWidth: 2, backgroundColor: `${colors.primary}0D` }]}>
            <View style={[s.row, { gap: 8 }]}>
              <Feather name={m === "cash" ? "dollar-sign" : "credit-card"} size={16} color={payment === m ? colors.primary : colors.textSecondary} />
              <Text style={[s.body, { fontFamily: "Inter_700Bold" }]}>{t(`trip.${m}`)}</Text>
            </View>
            <Text style={s.subtitle} numberOfLines={1}>{m === "cash" ? t("ux.cash_sub") : walletBalance == null ? "—" : rwf(walletBalance)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {walletShort ? (
        <View style={[s.card, s.row, { borderColor: colors.primary }]}>
          <Feather name="info" size={16} color={colors.textSecondary} />
          <Text style={[s.subtitle, { flex: 1 }]}>{t("ux.wallet_short", { balance: (walletBalance ?? 0).toLocaleString() })}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={onTopUp} style={[s.chip, s.chipActive]}><Text style={[s.chipText, { color: colors.primary }]}>{t("ux.add_money")}</Text></TouchableOpacity>
        </View>
      ) : null}

      {scheduled ? (
        <View style={[s.row, { flexWrap: "wrap" }]}>
          <Feather name="clock" size={16} color={colors.primary} />
          <TouchableOpacity accessibilityRole="button" onPress={() => setPicker("date")} style={s.chip}><Text style={s.chipText}>{scheduledAt.toLocaleDateString()}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setPicker("time")} style={s.chip}><Text style={s.chipText}>{scheduledAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setScheduled(false)} style={{ padding: 8 }}><Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>{t("ux.go_now_instead")}</Text></TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity accessibilityRole="button" onPress={() => setScheduled(true)} style={[s.row, { paddingVertical: 4 }]}>
          <Feather name="clock" size={16} color={colors.primary} />
          <Text style={{ color: colors.primary, fontFamily: "Inter_600SemiBold" }}>{t("ux.schedule_later")}</Text>
        </TouchableOpacity>
      )}
      {picker ? (
        <DateTimePicker
          value={scheduledAt}
          mode={picker}
          minimumDate={new Date()}
          maximumDate={new Date(Date.now() + 7 * 24 * 60 * 60_000)}
          minuteInterval={5}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onValueChange={(_e: unknown, value?: Date) => { setPicker(null); if (value) setScheduledAt(value); }}
          onDismiss={() => setPicker(null)}
        />
      ) : null}

      {shownError ? <Text accessibilityRole="alert" style={s.error}>{shownError}</Text> : null}
      <TouchableOpacity accessibilityRole="button" disabled={!option || submitting} onPress={submit} style={[s.primaryBtn, (!option || submitting) && { opacity: 0.6 }]}>
        {submitting ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{t(scheduled ? "ux.schedule_ride" : rideType === "parcel" ? "trip.request_parcel" : "trip.request")}{option ? ` · ${rwf(price)}` : ""}</Text>}
      </TouchableOpacity>
    </View>
  );
}
