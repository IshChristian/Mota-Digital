import React, { useEffect, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { driverApi, ridesApi, getApiErrorMessage } from "@/services/api";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { StatusPill } from "@/components/driver/DriverUI";
import { SlideButton } from "@/components/driver/SlideButton";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RequestRouteMap } from "@/components/driver/RequestRouteMap";
import { useWideLayout } from "@/hooks/useWideLayout";

type RideRequest = {
  id?: string;
  _id?: string;
  pickup?: { address?: string; name?: string; distanceKm?: number; latitude?: number; longitude?: number } | string;
  destination?:
    | { address?: string; name?: string; distanceKm?: number; latitude?: number; longitude?: number }
    | string;
  offeredFare?: number;
  fare?: number;
  driverEarning?: number;
  commissionAmount?: number;
  commissionRate?: number;
  passengers?: number;
  scheduledTime?: string;
  scheduledDate?: string;
  estimatedDistanceKm?: number;
  estimatedDurationMin?: number;
  maximumFare?: number;
  /** Price this driver already proposed. */
  counterSent?: number;
  /** The passenger chose this driver by name, plate or phone. */
  requestedYou?: boolean;
  expiresAt?: string;
  rideType?: "ride" | "parcel";
  vehicleType?: "motor" | "car";
  paymentMethod?: "cash" | "momo" | "wallet";
  parcel?: { size?: string; description?: string };
};

interface RideRequestModalProps {
  request: RideRequest | null;
  /** Position among the open requests (0-based) and how many there are. */
  index?: number;
  total?: number;
  onMove?: (step: 1 | -1) => void;
  /** Put the alert away without answering; the request stays in the Requests tab. */
  onLater: () => void;
  notice?: string;
  onAccept: (id: string) => Promise<void> | void;
  onDecline: (id: string) => Promise<void> | void;
}

/** How long the alert stays up before it moves to the Requests tab. */
const ALERT_SECONDS = 30;

function Countdown({ seconds, total }: { seconds: number; total: number }) {
  const { colors } = useTheme();
  const t = useT();
  const urgent = seconds <= 10;
  const color = urgent ? colors.error : colors.primary;
  return (
    <View accessible accessibilityLabel={t("dx.closes_in", { s: String(Math.max(0, seconds)) })} style={[styles.countdown, { borderColor: `${color}40` }]}>
      <View style={[styles.countdownFill, { backgroundColor: `${color}22`, height: `${Math.max(0, Math.min(1, seconds / total)) * 100}%` }]} />
      <Text style={[styles.countdownText, { color }]}>{Math.max(0, seconds)}</Text>
      <Text style={[styles.countdownUnit, { color: colors.textSecondary }]}>s</Text>
    </View>
  );
}

function Fact({ icon, strong, label }: { icon: React.ComponentProps<typeof Feather>["name"]; strong: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fact, { backgroundColor: colors.backgroundElevated }]} accessible accessibilityLabel={`${strong} ${label}`}>
      <Feather name={icon} size={15} color={colors.primary} />
      <Text style={[styles.factStrong, { color: colors.textPrimary }]} numberOfLines={1}>{strong}</Text>
      <Text style={[styles.factLabel, { color: colors.textSecondary }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function place(value: RideRequest["pickup"], fallback: string) {
  if (typeof value === "string") return value;
  return value?.name || value?.address || fallback;
}

export function RideRequestModal({
  request,
  index = 0,
  total = 1,
  onMove,
  onLater,
  notice,
  onAccept,
  onDecline,
}: RideRequestModalProps) {
  const { colors } = useTheme();
  const t = useT();
  const { wide } = useWideLayout();
  const insets = useSafeAreaInsets();
  const [action, setAction] = useState<"accept" | "decline" | "counter" | null>(null);
  const [counterSent, setCounterSent] = useState<number | null>(null);
  const [counterError, setCounterError] = useState("");

  const receiptId = request?.id || request?._id;
  const [left, setLeft] = useState(ALERT_SECONDS);
  // Reset only for a different request: a live refresh of the same one keeps "offer sent".
  useEffect(() => { setAction(null); setCounterSent(request?.counterSent ?? null); setCounterError(""); setLeft(ALERT_SECONDS); }, [receiptId]);
  // The alert rings for a short time, then steps aside; the request stays in the Requests tab.
  useEffect(() => {
    if (!receiptId || action) return;
    if (left <= 0) { onLater(); return; }
    const timer = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [receiptId, left, action]);
  useEffect(() => {
    if (receiptId) void driverApi.acknowledgeOffer(receiptId).catch(() => console.warn('Offer receipt could not be recorded.'));
  }, [receiptId]);

  if (!request) return null;
  const rideId = request.id || request._id;
  const pickup = place(request.pickup, t("drive.pickup_location"));
  const destination = place(request.destination, t("drive.destination"));
  const tripDistance =
    request.estimatedDistanceKm ??
    (typeof request.destination === "object"
      ? request.destination?.distanceKm
      : undefined);
  const pickupDistance =
    typeof request.pickup === "object" ? request.pickup?.distanceKm : undefined;

  const submit = async (next: "accept" | "decline") => {
    if (!rideId || action) return;
    setAction(next);
    try {
      await (next === "accept" ? onAccept(rideId) : onDecline(rideId));
    } finally {
      setAction(null);
    }
  };

  return (
    <Modal visible transparent onRequestClose={() => { if (action !== "accept") onLater(); }} animationType={wide ? "fade" : "slide"} statusBarTranslucent>
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <View
          style={[styles.sheet, wide && styles.sheetWide, { backgroundColor: colors.backgroundCard }]}
        >
          {wide ? (
            <View style={styles.wideMap}>
              <RequestRouteMap rideId={rideId} pickup={request.pickup} destination={request.destination} height="100%" zoomControls />
            </View>
          ) : <View style={[styles.handle, { backgroundColor: colors.border }]} />}
          <View style={wide ? { flex: 1 } : { flexShrink: 1 }}>
          {total > 1 ? (
            <View style={styles.pager}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("drive.prev_request")} disabled={action !== null || index === 0} onPress={() => onMove?.(-1)} style={[styles.pagerBtn, { backgroundColor: colors.backgroundElevated, opacity: index === 0 ? 0.4 : 1 }]}><Feather name="chevron-left" size={22} color={colors.textPrimary} /></TouchableOpacity>
              <Text accessibilityLiveRegion="polite" style={[styles.pagerText, { color: colors.textPrimary }]}>{t("drive.request_n", { n: String(index + 1), total: String(total) })}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("drive.next_request")} disabled={action !== null || index >= total - 1} onPress={() => onMove?.(1)} style={[styles.pagerBtn, { backgroundColor: colors.backgroundElevated, opacity: index >= total - 1 ? 0.4 : 1 }]}><Feather name="chevron-right" size={22} color={colors.textPrimary} /></TouchableOpacity>
            </View>
          ) : null}
          <ScrollView
            style={[wide ? { flex: 1 } : { flexShrink: 1 }, Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null]}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <View style={styles.titleRow}>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <StatusPill label={request.requestedYou ? t("dx.requested_you_pill") : request.rideType === "parcel" ? t("drive.new_parcel") : t("drive.new_request")} tone={request.requestedYou ? "success" : "warning"} />
                <Text accessibilityLiveRegion="polite" style={[styles.earn, { color: colors.success }]}>
                  {t("dx.you_earn", { amount: Number(request.driverEarning ?? request.offeredFare ?? request.fare ?? 0).toLocaleString() })}
                </Text>
                <Text style={[styles.fareLabel, { color: colors.textSecondary }]}>
                  {[
                    t("dx.fare_line", { amount: Number(request.offeredFare ?? request.fare ?? 0).toLocaleString() }),
                    request.paymentMethod ? t(request.paymentMethod === "cash" ? "drive.cash" : request.paymentMethod === "momo" ? "drive.momo" : "drive.wallet") : null,
                    typeof request.commissionAmount === "number" ? t("dx.commission_short", { amount: request.commissionAmount.toLocaleString() }) : null,
                  ].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Countdown seconds={left} total={ALERT_SECONDS} />
            </View>

            <View style={styles.facts}>
              <Fact icon="navigation" strong={pickupDistance === undefined ? "—" : `${pickupDistance.toFixed(1)} km`} label={t("dx.to_pickup")} />
              <Fact icon="map" strong={tripDistance === undefined ? "—" : `${Number(tripDistance).toFixed(1)} km`} label={request.estimatedDurationMin ? t("dx.trip_min", { min: String(request.estimatedDurationMin) }) : t("drive.trip")} />
              {(request.passengers || 1) > 1 ? <Fact icon="users" strong={String(request.passengers)} label={t("drive.passengers")} /> : null}
              {request.scheduledTime ? <Fact icon="calendar" strong={request.scheduledTime} label={request.scheduledDate || t("drive.requested_time")} /> : null}
            </View>

            <View style={[styles.routeCard, { backgroundColor: colors.backgroundElevated }]}>
              <View style={styles.route}>
                <View style={styles.rail}>
                  <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                  <View style={[styles.line, { backgroundColor: colors.border }]} />
                  <View style={[styles.dot, { backgroundColor: colors.success }]} />
                </View>
                <View style={styles.routeCopy}>
                  <Text style={[styles.place, { color: colors.textPrimary }]} numberOfLines={2} accessibilityLabel={`${t("drive.pickup")}: ${pickup}`}>{pickup}</Text>
                  <Text style={[styles.place, { color: colors.textPrimary }]} numberOfLines={2} accessibilityLabel={`${t("drive.destination")}: ${destination}`}>{destination}</Text>
                </View>
              </View>
            </View>

            {request.rideType === "parcel" ? (
              <View style={[styles.schedule, { borderColor: colors.border }]}>
                <Feather name="package" size={18} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.scheduleValue, { color: colors.textPrimary }]}>{t("drive.parcel", { size: request.parcel?.size || "small" })}{request.parcel?.description ? ` · ${request.parcel.description}` : ""}</Text>
                  <Text style={[styles.label, { color: colors.textSecondary }]}>{t("drive.recipient_code_note").toUpperCase()}</Text>
                </View>
              </View>
            ) : null}

            {!wide ? <RequestRouteMap rideId={rideId} pickup={request.pickup} destination={request.destination} height={150} /> : null}

            {rideId && request.maximumFare && Number(request.offeredFare ?? 0) < request.maximumFare ? (
              <View style={{ gap: 8 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{t("drive.propose").toUpperCase()}</Text>
                {counterSent ? (
                  <Text style={{ color: colors.success }}>{t("drive.offered", { amount: counterSent.toLocaleString() })}</Text>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {[200, 500, 1000].map((by) => {
                      const amount = Math.min(request.maximumFare!, Number(request.offeredFare ?? 0) + by);
                      return (
                        <TouchableOpacity key={by} accessibilityRole="button" accessibilityLabel={t("dx.offer_amount", { amount: amount.toLocaleString() })} disabled={action !== null} onPress={async () => {
                          setAction("counter"); setCounterError("");
                          try { await ridesApi.counterOffer(rideId, amount); setCounterSent(amount); }
                          catch (e) { setCounterError(getApiErrorMessage(e)); }
                          finally { setAction(null); }
                        }} style={[styles.button, { flex: 1, backgroundColor: colors.backgroundElevated, opacity: action ? 0.55 : 1 }]}>
                          <Text style={[styles.secondaryText, { color: colors.textPrimary }]}>{amount.toLocaleString()}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
                {counterError ? <Text style={[styles.error, { color: colors.error }]}>{counterError}</Text> : null}
              </View>
            ) : null}

            {!rideId ? (
              <Text style={[styles.error, { color: colors.error }]}>{t("drive.missing_id")}</Text>
            ) : null}
          </ScrollView>
          {/* Outside the scroll area: always in reach, and sliding never fights scrolling. */}
          <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
            {notice ? <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.error }]}>{notice}</Text> : null}
            <SlideButton key={rideId} label={t("drive.accept_ride")} icon="check" color={colors.success} disabled={!rideId} loading={action === "accept"} onConfirm={() => submit("accept")} />
            <View style={styles.actions}>
              <TouchableOpacity accessibilityRole="button" disabled={action === "accept"} onPress={onLater} style={[styles.button, { backgroundColor: colors.backgroundElevated, opacity: action === "accept" ? 0.55 : 1 }]}>
                <Text style={[styles.secondaryText, { color: colors.textPrimary }]}>{t("drive.later")}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" disabled={!rideId || action !== null} onPress={() => void submit("decline")} style={[styles.button, { backgroundColor: colors.backgroundElevated, opacity: !rideId || action ? 0.55 : 1 }]}>
                <Text style={[styles.secondaryText, { color: colors.error }]}>{t("drive.decline")}</Text>
              </TouchableOpacity>
            </View>
          </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  earn: { fontSize: 28, fontFamily: "Inter_700Bold" },
  countdown: { width: 58, height: 58, borderRadius: 29, borderWidth: 2, alignItems: "center", justifyContent: "center", overflow: "hidden", flexDirection: "row" },
  countdownFill: { position: "absolute", left: 0, right: 0, bottom: 0 },
  countdownText: { fontSize: 20, fontFamily: "Inter_700Bold" },
  countdownUnit: { fontSize: 11, marginTop: 6 },
  facts: { flexDirection: "row", gap: 8 },
  fact: { flex: 1, minWidth: 0, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, gap: 2 },
  factStrong: { fontSize: 17, fontFamily: "Inter_700Bold" },
  factLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "91%",
    width: "100%", maxWidth: 760, alignSelf: "center",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 10,
  },
  handle: { width: 46, height: 5, borderRadius: 3, alignSelf: "center" },
  overlayWide: { justifyContent: "center", padding: 32 },
  sheetWide: { flexDirection: "row", maxWidth: 1040, height: "86%", maxHeight: 720, borderRadius: 28, paddingTop: 0, overflow: "hidden" },
  wideMap: { flex: 1.1, padding: 12 },
  content: { padding: 20, gap: 18 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  footerFare: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  footerAmount: { flexShrink: 0, fontFamily: "Inter_700Bold", fontSize: 20 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 12 },
  pagerBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  pagerText: { fontFamily: "Inter_700Bold", fontSize: 14 },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 14,
  },
  title: { flexShrink: 1, fontFamily: "Inter_700Bold", fontSize: 24, marginTop: 9 },
  bell: {
    flexShrink: 0,
    width: 48,
    height: 48,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  routeCard: { borderRadius: 20, padding: 17 },
  route: { flexDirection: "row", gap: 14 },
  rail: { width: 12, alignItems: "center", paddingVertical: 5 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  line: { width: 2, flex: 1, minHeight: 42 },
  routeCopy: { flex: 1, minWidth: 0, gap: 22 },
  label: {
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  place: { fontFamily: "Inter_600SemiBold", fontSize: 15, lineHeight: 21 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  schedule: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  scheduleValue: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  fareCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 17,
    alignItems: "center",
  },
  fareLabel: { fontFamily: "Inter_500Medium", fontSize: 13 },
  fare: { fontFamily: "Inter_700Bold", fontSize: 27, marginTop: 4 },
  error: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  button: {
    flexGrow: 1, flexBasis: 120,
    minHeight: 48,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  secondaryText: { flexShrink: 1, textAlign: "center", fontFamily: "Inter_700Bold", fontSize: 15 },
});
