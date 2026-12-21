import { useState } from "react";
import { ActivityIndicator, Image, Text, TouchableOpacity, View } from "react-native";
import { callNumber, shareMessage } from "@/utils/share";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { Alert } from "@/components/GlobalAlert";
import { ridesApi, getApiErrorMessage } from "@/services/api";
import type { RideView } from "@/hooks/usePassengerRide";
import { haversineKm } from "@/utils/geo";
import { rideStyles } from "./rideStyles";
import { useAuth } from "@/context/AuthContext";
import { RwandaPhoneInput } from "@/components/RwandaPhoneInput";
import { normalizeRwandaPhone } from "@/utils/rwandaPhone";
import { PromoCodeInput } from "@/components/payments/PromoCodeInput";
import type { PromoPreview } from "@/services/api";

type Props = {
  ride: RideView;
  momoAvailable: boolean;
  /** Minutes until the driver reaches the pickup, from the same road route the map shows. */
  etaMin?: number | null;
  onChanged: () => void;
  onCancel: () => void;
  onSos: () => void;
};

const STEPS: Array<[string, string[]]> = [
  ["ux.step_accepted", ["approaching", "accepted", "arrived", "start_requested", "in_progress", "stop_requested", "awaiting_payment"]],
  ["ux.step_pickup", ["arrived", "start_requested", "in_progress", "stop_requested", "awaiting_payment"]],
  ["ux.step_on_way", ["in_progress", "stop_requested", "awaiting_payment"]],
  ["ux.step_arrived", ["awaiting_payment"]],
];

export function TripPanel({ ride, momoAvailable, etaMin: routeEtaMin, onChanged, onCancel, onSos }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const { user } = useAuth();
  // The passenger may pay from any MoMo number; paying from their own also confirms it.
  const [payPhone, setPayPhone] = useState(user?.phone || "");
  const [payError, setPayError] = useState("");
  // A promo code applies to MoMo and wallet rides; the backend computes the price.
  const [promo, setPromo] = useState<PromoPreview | null>(null);
  const [promoKey, setPromoKey] = useState(0);
  // A code refused at payment time (e.g. used up meanwhile) is cleared so the next tap pays full price.
  const withPromo = (call: () => Promise<unknown>) => async () => {
    try { return await call(); }
    catch (e: any) { if (e?.response?.data?.reason) { setPromo(null); setPromoKey((k) => k + 1); } throw e; }
  };
  const toPay = promo ? promo.payAmount : ride.fare;
  const payByMomo = () => {
    const phone = normalizeRwandaPhone(payPhone);
    if (!phone && promo?.payAmount !== 0) { setPayError(t("money.invalid_phone")); return; }
    setPayError("");
    act("pay", withPromo(() => ridesApi.payRide(ride._id, phone || undefined, promo?.code)));
  };
  const d = ride.driver;
  const status = ride.rideStatus;
  const preStart = ["accepted", "approaching", "arrived", "start_requested"].includes(status);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try { await fn(); onChanged(); }
    catch (e) { Alert.alert(t("ux.action_failed"), getApiErrorMessage(e)); }
    finally { setBusy(null); }
  };

  // One arrival time everywhere: the map's road route when it is known, else a straight-line guess.
  const etaMin = (() => {
    if (!["approaching", "accepted"].includes(status)) return null;
    if (routeEtaMin != null) return Math.max(1, routeEtaMin);
    if (!d?.lastLocation) return null;
    const km = haversineKm(d.lastLocation, ride.pickup) * 1.3;
    return Math.max(1, Math.round((km / (ride.vehicleType === "car" ? 20 : 25)) * 60));
  })();
  const locationFresh = d?.lastLocationAt ? Date.now() - Date.parse(d.lastLocationAt) < 60_000 : false;

  const headline = status === "arrived" || status === "start_requested" ? t("trip.driver_arrived")
    : status === "in_progress" ? t("trip.in_progress")
    : status === "stop_requested" ? t("trip.arriving")
    : status === "awaiting_payment" ? t("trip.payment")
    : t("trip.driver_coming");

  const call = () => act("call", async () => {
    const res = await ridesApi.call(ride._id);
    if (res.data.data.mode === "direct" && res.data.data.phone) await callNumber(res.data.data.phone);
    else Alert.alert(t("drive.connecting_call"), res.data.data.message || t("drive.answer_call"));
  });
  const share = () => act("share", async () => {
    const res = await ridesApi.share(ride._id);
    await shareMessage({ message: t("trip.share_message", { url: res.data.data.url }) });
  });

  return (
    <View style={s.panel}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <View style={{ flex: 1 }}>
          <Text accessibilityLiveRegion="polite" style={s.title}>{headline}</Text>
          <Text style={s.subtitle}>
            {etaMin ? `${t("trip.min_away", { min: String(etaMin) })} · ` : ""}{ride.destination.name}
            {!locationFresh && preStart ? ` · ${t("ux.waiting_driver_gps")}` : ""}
          </Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("trip.sos")} onPress={onSos} style={{ backgroundColor: colors.error, borderRadius: 22, paddingHorizontal: 14, height: 44, justifyContent: "center" }}>
          <Text style={{ color: "#fff", fontFamily: "Inter_700Bold" }}>{t("trip.sos")}</Text>
        </TouchableOpacity>
      </View>

      {d ? (
        <View style={[s.card, s.row]}>
          {d.avatarUrl ? <Image source={{ uri: d.avatarUrl }} style={{ width: 56, height: 56, borderRadius: 28 }} accessibilityIgnoresInvertColors /> : <View style={[s.iconBubble, { width: 56, height: 56, borderRadius: 28 }]}><Feather name="user" size={24} color={colors.primary} /></View>}
          <View style={{ flex: 1 }}>
            <Text style={s.body}>{d.firstName} · ★ {d.rating?.toFixed(1) ?? "—"} <Text style={s.subtitle}>({t("ux.trips_count", { count: String(d.totalRides ?? 0) })})</Text></Text>
            <Text style={s.subtitle}>{[d.vehicleColor, d.vehicleMake].filter(Boolean).join(" ") || (ride.vehicleType === "car" ? t("trip.car") : t("trip.moto"))}</Text>
          </View>
          <View style={{ backgroundColor: colors.textPrimary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Text accessibilityLabel={t("ux.plate_label", { plate: d.plate || "" })} style={{ color: colors.background, fontFamily: "Inter_700Bold", letterSpacing: 1 }}>{d.plate || "—"}</Text>
          </View>
        </View>
      ) : null}

      {preStart && ride.ridePin ? (
        <View style={[s.card, s.row, { justifyContent: "space-between" }]}>
          <View style={{ flex: 1 }}><Text style={s.label}>{t("trip.trip_pin")}</Text><Text style={s.subtitle}>{t("trip.pin_help")}</Text></View>
          <Text accessibilityLabel={`PIN ${ride.ridePin.split("").join(" ")}`} style={{ fontSize: 28, fontFamily: "Inter_700Bold", color: colors.textPrimary, letterSpacing: 6 }}>{ride.ridePin}</Text>
        </View>
      ) : null}

      <View style={s.row}>
        {[
          { key: "call", icon: "phone" as const, label: t("trip.call"), onPress: call },
          { key: "chat", icon: "message-circle" as const, label: t("trip.chat"), onPress: () => router.push({ pathname: "/ride-chat/[id]", params: { id: ride._id, name: d?.firstName || "" } } as any) },
          { key: "share", icon: "share-2" as const, label: t("trip.share"), onPress: share },
        ].map((a) => (
          <TouchableOpacity key={a.key} accessibilityRole="button" accessibilityLabel={a.label} disabled={!!busy} onPress={a.onPress} style={[s.secondaryBtn, { flex: 1, flexDirection: "column", gap: 4, paddingVertical: 8 }]}>
            {busy === a.key ? <ActivityIndicator color={colors.primary} /> : <Feather name={a.icon} size={18} color={colors.primary} />}
            <Text style={[s.subtitle, { color: colors.textPrimary }]}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[s.row, { gap: 6 }]}>
        {STEPS.map(([label, states]) => {
          const done = states.includes(status);
          return <View key={label} style={{ flex: 1, gap: 4 }}><View style={{ height: 4, borderRadius: 2, backgroundColor: done ? colors.primary : colors.border }} /><Text style={[s.subtitle, { fontSize: 11 }, done && { color: colors.textPrimary }]}>{t(label)}</Text></View>;
        })}
      </View>

      {status === "start_requested" ? <Text style={s.subtitle}>{t("ux.confirm_start_help")}</Text> : null}
      {status === "start_requested" ? (
        <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => act("start", () => ridesApi.confirmStart(ride._id))} style={s.primaryBtn}>
          {busy === "start" ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{t("trip.confirm_start")}</Text>}
        </TouchableOpacity>
      ) : null}
      {status === "stop_requested" ? (
        <View style={{ gap: 8 }}>
          <Text style={s.subtitle}>{t("ux.confirm_arrival_help")}</Text>
          {/* Wallet rides are charged at "Confirm arrival", so their promo box sits here. */}
          {ride.paymentMethod === "wallet" ? <PromoCodeInput key={promoKey} appliesTo="ride" rideId={ride._id} disabled={!!busy} onChange={setPromo} /> : null}
          <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={() => act("stop", withPromo(() => ridesApi.confirmStop(ride._id, ride.paymentMethod === "wallet" ? promo?.code : undefined)))} style={s.primaryBtn}>
            {busy === "stop" ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{t("trip.confirm_arrival")}{ride.paymentMethod === "wallet" && promo ? ` · ${promo.payAmount === 0 ? t("promo.free") : `${promo.payAmount.toLocaleString()} RWF`}` : ""}</Text>}
          </TouchableOpacity>
        </View>
      ) : null}
      {status === "awaiting_payment" ? (
        ride.paymentStatus === "successful" ? (
          <View style={[s.card, s.row]}><Feather name="check-circle" size={18} color={colors.success} /><Text style={[s.body, { flex: 1 }]}>{t("ux.payment_received_finishing")}</Text></View>
        ) : ride.paymentMethod === "cash" ? (
          <View style={s.card}><Text style={s.body}>{t("trip.pay_cash", { amount: ride.fare.toLocaleString() })}</Text></View>
        ) : ride.paymentMethod === "momo" && momoAvailable ? (
          <View style={{ gap: 8 }}>
            {promo?.payAmount === 0 ? null : <><Text style={s.body}>{t("money.pay_from")}</Text>
            <RwandaPhoneInput value={payPhone} onChangeText={setPayPhone} accessibilityLabel={t("money.pay_from")} /></>}
            <PromoCodeInput key={promoKey} appliesTo="ride" rideId={ride._id} disabled={!!busy} onChange={setPromo} />
            {payError ? <Text style={[s.body, { color: colors.error }]}>{payError}</Text> : null}
            <TouchableOpacity accessibilityRole="button" disabled={!!busy} onPress={payByMomo} style={s.primaryBtn}>
              {busy === "pay" ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{promo?.payAmount === 0 ? t("fee.pay_free") : `${t("trip.pay_now", { amount: toPay.toLocaleString() })} · MoMo`}</Text>}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.card}><Text style={s.body}>{ride.paymentMethod === "wallet" ? t("ux.wallet_payment_failed") : t("trip.pay_cash", { amount: ride.fare.toLocaleString() })}</Text></View>
        )
      ) : null}

      {preStart && status !== "start_requested" ? (
        <TouchableOpacity accessibilityRole="button" onPress={onCancel} style={s.secondaryBtn}><Text style={s.secondaryText}>{t("trip.cancel")}</Text></TouchableOpacity>
      ) : null}
    </View>
  );
}
