import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Image, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { useT } from "@/context/I18nContext";
import { Alert } from "@/components/GlobalAlert";
import { ridesApi, realtimeApi, walletApi, productionApi, placesApi, mapsApi, getApiErrorMessage, type FareOption, type Place, type RouteResult } from "@/services/api";
import { nameForPoint } from "@/utils/formatPlace";
import { decodePolyline, haversineKm } from "@/utils/geo";
import { useLiveLocation } from "@/hooks/useLiveLocation";
import { useRoadRoute, remaining } from "@/hooks/useRoadRoute";
import { GetAppCard } from "@/components/web/GetAppCard";
import { useWideLayout } from "@/hooks/useWideLayout";
import { kigaliParts } from "@/utils/kigaliTime";
import { usePassengerRide } from "@/hooks/usePassengerRide";
import { MapCanvas } from "@/components/passenger/ride/MapCanvas";
import { WhereToPanel } from "@/components/passenger/ride/WhereToPanel";
import { FindDriverSheet } from "@/components/passenger/ride/FindDriverSheet";
import type { DriverSearchResult } from "@/services/api";
import { TripOptionsPanel, type TripChoice } from "@/components/passenger/ride/TripOptionsPanel";
import { VerifyToRideCard, usePassengerVerification } from "@/components/passenger/VerifyToRideCard";
import { SearchingPanel } from "@/components/passenger/ride/SearchingPanel";
import { TripPanel } from "@/components/passenger/ride/TripPanel";
import { CancelSheet, RatingSheet, SosSheet } from "@/components/passenger/ride/RideModals";
import { RetryPanel, type RetryReason } from "@/components/passenger/ride/RetryPanel";
import { VehicleCard } from "@/components/passenger/ride/VehicleCard";
import { SignUpSheet } from "@/components/passenger/SignUpSheet";
import { savePendingTrip, takePendingTrip } from "@/services/pendingTrip";

const KIGALI = { latitude: -1.9536, longitude: 30.0606 };
type Point = { latitude: number; longitude: number };

export default function PassengerHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, isAuthenticated } = useAuth();
  // Someone who tapped "Get a ride" without an account: they can plan a trip and see prices;
  // anything that needs an account (booking, profile, wallet, saved places) asks them to sign up.
  const guest = !isAuthenticated;
  const [signUpReason, setSignUpReason] = useState<null | "book" | "account">(null);
  const t = useT();
  const trip = usePassengerRide(!guest);
  const ride = trip.ride;

  // ─── Where the passenger is and wants to go ────────────────────────────────
  const live = useLiveLocation();
  const gps: Point | null = live.position ? { latitude: live.position.latitude, longitude: live.position.longitude } : null;
  const [gpsName, setGpsName] = useState(t("trip.current_location"));
  const locationIssue = live.issue;
  const [pickupOverride, setPickupOverride] = useState<Place | null>(null);
  const [destination, setDestination] = useState<Place | null>(null);
  const [rideType, setRideType] = useState<"ride" | "parcel">("ride");
  const pickup: Place = pickupOverride ?? { name: gpsName, ...(gps ?? KIGALI) };
  // "Choose pickup on the map": the next tap on the map sets the pickup instead of the destination.
  const [pickOnMap, setPickOnMap] = useState(false);

  // "Book again" from ride history opens here with the destination filled in.
  const params = useLocalSearchParams<{ toName?: string; toLat?: string; toLng?: string }>();
  useEffect(() => {
    const latitude = Number(params.toLat), longitude = Number(params.toLng);
    if (!params.toLat || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    setDestination({ name: params.toName || t("ux.pinned_location"), latitude, longitude });
    router.setParams({ toName: undefined, toLat: undefined, toLng: undefined } as any);
  }, [params.toLat, params.toLng]);

  // Back from signing up: put the trip they planned as a guest back on screen. The vehicle they
  // picked is pre-selected; email/ID steps (if any) show as soon as they tap Request.
  const [restoredVehicle, setRestoredVehicle] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (guest) return;
    let active = true;
    void takePendingTrip().then((saved) => {
      if (!active || !saved) return;
      setSignUpReason(null);
      if (saved.pickup) setPickupOverride(saved.pickup);
      setRideType(saved.rideType);
      setRestoredVehicle(saved.vehicleType);
      setDestination(saved.destination);
      setNotice(t("gs.trip_ready"));
    });
    return () => { active = false; };
  }, [guest]);

  // Short confirmations in place of pop-ups ("Saved as Home", "Ride scheduled"…).
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Name the GPS pickup once (and again if the passenger moves ~300 m).
  const namedAt = useRef<Point | null>(null);
  useEffect(() => {
    if (!gps || (namedAt.current && haversineKm(namedAt.current, gps) < 0.3)) return;
    namedAt.current = gps;
    void nameForPoint(gps, t("trip.current_location")).then(setGpsName);
  }, [gps?.latitude, gps?.longitude]);

  // ─── Prices for every vehicle once a destination is chosen ─────────────────
  const [options, setOptions] = useState<FareOption[] | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  // Road route for the map line and turn-by-turn directions (Google, else OpenStreetMap).
  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null);
  // GPS updates every few seconds; re-quote only when the pickup moves ~100 m, or the
  // destination/ride type changes. A re-quote for the same trip keeps the current prices on
  // screen (no blank spinner) so the offer the passenger is typing is never wiped.
  const quotePickupKey = `${pickup.latitude.toFixed(3)},${pickup.longitude.toFixed(3)}`;
  const tripKey = destination ? `${destination.latitude},${destination.longitude}:${rideType}` : "";
  const quotedTrip = useRef("");
  useEffect(() => {
    if (!destination) { setRouteInfo(null); return; }
    let active = true;
    mapsApi.getRoute(pickup, destination).then((res) => active && setRouteInfo(res.data.data)).catch(() => {});
    return () => { active = false; };
  }, [destination?.latitude, destination?.longitude, quotePickupKey]);
  useEffect(() => {
    if (!destination) { setOptions(null); setRouteInfo(null); quotedTrip.current = ""; return; }
    let active = true;
    if (quotedTrip.current !== tripKey) { setOptions(null); setRouteInfo(null); }
    quotedTrip.current = tripKey;
    setOptionsError("");
    ridesApi.estimateOptions(pickup, destination, rideType)
      .then((res) => {
        if (!active) return;
        const list = res.data?.data?.options ?? [];
        if (list.length) setOptions(list);
        else setOptionsError(t("ux.prices_unavailable"));
      })
      .catch((e) => active && setOptionsError(getApiErrorMessage(e)));
    return () => { active = false; };
  }, [tripKey, quotePickupKey]);
  // The wallet balance is shown on the home panel, so it is fresh whenever the screen is opened.
  const loadBalance = useCallback(() => guest ? Promise.resolve() : walletApi.getBalance().then((res) => setWalletBalance(Number(res.data?.balance ?? 0))).catch(() => {}), [guest]);
  useFocusEffect(useCallback(() => { void loadBalance(); }, [loadBalance]));
  const openWallet = () => guest ? setSignUpReason("account") : router.push({ pathname: "/(passenger)/wallet", params: { deposit: "1" } } as any);

  // ─── Nearby drivers while planning (coarse positions from the server) ──────
  // ─── Available drivers around the pickup, refreshed every few seconds so they're seen moving ──
  const [nearby, setNearby] = useState<Array<Point & { id: string; heading?: number | null; vehicle?: "car" | "moto" | null }>>([]);
  // The vehicle a passenger tapped on the map (its driver's id), shown in a small card.
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const nearKey = `${pickup.latitude.toFixed(3)},${pickup.longitude.toFixed(3)}`;
  const searchingDrivers = !ride || ride.rideStatus === "searching" || ride.rideStatus === "requested";
  useEffect(() => {
    if (!searchingDrivers || (!gps && !pickupOverride)) { setNearby([]); return; }
    let active = true;
    const load = () => realtimeApi.getNearbyDrivers(pickup.latitude, pickup.longitude, 5)
      .then((res) => active && setNearby((res.data?.data || []).map((d: any, i: number) => ({ id: String(d.id ?? i), latitude: Number(d.latitude), longitude: Number(d.longitude), heading: d.heading ?? null, vehicle: d.vehicleType === "car" || d.vehicleType === "moto" ? d.vehicleType : null }))))
      .catch(() => {});
    load();
    const timer = setInterval(load, 5_000);
    return () => { active = false; clearInterval(timer); };
  }, [nearKey, searchingDrivers, Boolean(gps)]);

  // ─── While the driver comes: share the passenger's position with them, and track the driver ──
  const toPickup = Boolean(ride && ["accepted", "approaching", "arrived", "start_requested"].includes(ride.rideStatus));
  const sharedAt = useRef<{ at: number; point: Point } | null>(null);
  useEffect(() => {
    if (!toPickup || !gps) return;
    const last = sharedAt.current;
    if (last && Date.now() - last.at < 4000 && haversineKm(last.point, gps) < 0.01) return;
    sharedAt.current = { at: Date.now(), point: gps };
    realtimeApi.updateLocation(gps).catch(() => {});
  }, [toPickup, gps?.latitude, gps?.longitude]);
  const driverPoint = ride?.driver?.lastLocation ? { latitude: Number(ride.driver.lastLocation.latitude), longitude: Number(ride.driver.lastLocation.longitude) } : null;
  const onTrip = Boolean(ride && ["in_progress", "stop_requested"].includes(ride.rideStatus));
  const driverTarget = ride ? (toPickup ? ride.pickup : onTrip ? ride.destination : null) : null;
  const driverRoute = useRoadRoute(driverPoint, driverTarget, 0.2);
  const eta = remaining(driverRoute, driverPoint, driverTarget);

  // MoMo is no longer offered when booking; this only matters for rides booked with it earlier.
  const [momoAvailable, setMomoAvailable] = useState(false);
  useEffect(() => {
    if (guest) return;
    productionApi.status().then((res) => setMomoAvailable(res.data?.data?.features?.momoRidePayments === true)).catch(() => setMomoAvailable(false));
  }, [guest]);

  // ─── Requesting ────────────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);
  const [requestError, setRequestError] = useState("");
  // New passengers plan a trip and see prices freely; email + ID are asked for only when they
  // tap Request (the backend enforces the same rule with 403 VERIFY_TO_RIDE).
  const verification = usePassengerVerification();
  const [verifyPrompt, setVerifyPrompt] = useState(false);
  useEffect(() => {
    if (verifyPrompt && verification.needs && !verification.blocked) {
      setVerifyPrompt(false);
      setNotice(t("ux.verified_now_request"));
    }
  }, [verifyPrompt, verification.blocked, verification.needs]);

  // The last trip asked for, so "Try again" works after no driver answered or the driver cancelled.
  type TripRequest = { pickup: Place; destination: Place; rideType: "ride" | "parcel"; choice: TripChoice; driverId?: string };
  // A driver the passenger knows, found by name, plate or phone: the next request goes to them first.
  const [chosenDriver, setChosenDriver] = useState<DriverSearchResult | null>(null);
  const [findDriverOpen, setFindDriverOpen] = useState(false);
  const lastRequest = useRef<TripRequest | null>(null);
  const [retry, setRetry] = useState<null | { reason: RetryReason; trip: TripRequest; maxFare?: number }>(null);
  const [retryError, setRetryError] = useState("");

  const submitRide = async (req: TripRequest): Promise<string | null> => {
    try {
      const res = await ridesApi.requestRide({
        pickup: req.pickup, destination: req.destination,
        vehicleType: req.choice.vehicleType,
        rideType: req.rideType,
        parcel: req.choice.parcel,
        offeredFare: req.choice.offer,
        backupDrivers: 3,
        passengers: req.choice.passengers,
        paymentMethod: req.choice.paymentMethod,
        ...(req.choice.scheduledAt ? kigaliParts(req.choice.scheduledAt) : {}),
        ...(req.driverId ? { driverId: req.driverId } : {}),
      });
      const data = res.data?.data;
      // "Try again" later asks any nearby driver, not the chosen one again.
      lastRequest.current = { ...req, driverId: undefined };
      if (req.driverId) {
        if (data?.requestedDriver) setNotice(t("fd.sent_to", { name: chosenDriver?.name || "" }));
        setChosenDriver(null);
      }
      if (data?.rideStatus === "scheduled") {
        setNotice(t("ux.ride_scheduled"));
        resetPlanning();
      } else {
        trip.setNotifiedDrivers(data?.notifiedDrivers ?? 0);
        await trip.refresh();
      }
      return null;
    } catch (e: any) {
      const body = e?.response?.data;
      if (e?.response?.status === 409 && body?.rideId) { await trip.refresh(); return null; } // already had a ride: show it
      if (body?.code === "VERIFY_TO_RIDE") { await verification.refresh(); setVerifyPrompt(true); return null; }
      if (body?.code === "INSUFFICIENT_WALLET_BALANCE") return t("ux.wallet_short_server");
      return getApiErrorMessage(e);
    }
  };

  const request = async (choice: TripChoice) => {
    if (!destination) return;
    setRequestError("");
    if (guest) {
      // Keep the trip, then sign up; they come back here with it ready to request.
      await savePendingTrip({ pickup: pickupOverride, destination, rideType, vehicleType: choice.vehicleType });
      setSignUpReason("book");
      return;
    }
    if (verification.blocked) { setVerifyPrompt(true); return; }
    setSubmitting(true);
    const error = await submitRide({ pickup, destination, rideType, choice, driverId: chosenDriver?.id });
    setSubmitting(false);
    if (error) setRequestError(error);
  };

  const retryRide = async (fare: number) => {
    if (!retry) return;
    setRetryError("");
    setSubmitting(true);
    const error = await submitRide({ ...retry.trip, driverId: undefined, choice: { ...retry.trip.choice, offer: fare, scheduledAt: null } });
    setSubmitting(false);
    if (error) setRetryError(error);
    else setRetry(null);
  };
  const changeRetryTrip = () => {
    if (!retry) return;
    setPickupOverride(retry.trip.pickup);
    setRideType(retry.trip.rideType);
    setDestination(retry.trip.destination);
    setRetry(null);
  };

  const resetPlanning = () => { setDestination(null); setOptions(null); setRideType("ride"); setVerifyPrompt(false); setRequestError(""); };
  useEffect(() => { if (ride) { resetPlanning(); setRetry(null); } }, [ride?._id]);
  useEffect(() => { setRequestError(""); }, [destination?.latitude, destination?.longitude]);

  // ─── Cancel / SOS / rating ─────────────────────────────────────────────────
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const cancel = async (reason: string) => {
    if (!ride) return;
    setCancelBusy(true);
    setCancelError("");
    try { await ridesApi.cancelRide(ride._id, reason); setCancelOpen(false); await trip.refresh(); }
    catch (e) { setCancelError(getApiErrorMessage(e)); }
    finally { setCancelBusy(false); }
  };
  const [sosOpen, setSosOpen] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const sendSos = async () => {
    setSosBusy(true);
    try {
      const res = await productionApi.createSafetyEvent({ rideId: ride?._id, type: "sos", category: "active_ride", location: gps ? { ...gps, capturedAt: new Date().toISOString() } : undefined });
      setSosOpen(false);
      Alert.alert(t("ux.sos_sent_title"), t("trip.sos_sent", { count: String(res.data?.data?.contactsNotified ?? 0) }));
    } catch (e) { Alert.alert(t("ux.sos_failed_title"), getApiErrorMessage(e)); }
    finally { setSosBusy(false); }
  };

  const finished = trip.finished;
  const [ratingBusy, setRatingBusy] = useState(false);
  useEffect(() => {
    if (!finished) return;
    if (finished.rideStatus === "cancelled" || finished.rideStatus === "expired") {
      const cancelledBy = String((finished.cancelledBy as any)?._id ?? finished.cancelledBy ?? "");
      const byMe = finished.rideStatus === "cancelled" && (!cancelledBy || cancelledBy === String(user?.id));
      if (byMe) setNotice(t("ux.you_cancelled"));
      else {
        // Retry with what was asked for; after an app restart, rebuild it from the ride itself.
        const tripAsked: TripRequest = lastRequest.current && lastRequest.current.destination.latitude === finished.destination.latitude
          ? lastRequest.current
          : {
            pickup: finished.pickup, destination: finished.destination, rideType: finished.rideType || "ride",
            choice: { vehicleType: finished.vehicleType, offer: finished.fare, passengers: finished.passengers || 1, paymentMethod: finished.paymentMethod === "wallet" ? "wallet" : "cash", scheduledAt: null },
          };
        setRetryError("");
        setRetry({ reason: finished.rideStatus === "expired" ? "expired" : "driver_cancelled", trip: { ...tripAsked, choice: { ...tripAsked.choice, offer: finished.fare } }, maxFare: finished.maximumFare });
      }
      trip.clearFinished();
    }
  }, [finished?._id, finished?.rideStatus]);
  const rate = async (rating: number, comment: string, tip: number) => {
    if (!finished) return;
    setRatingBusy(true);
    try {
      const res = await ridesApi.rateRide(finished._id, { rating, comment: comment || undefined, tip: tip || undefined });
      trip.clearFinished();
      setNotice(res.data?.tipError ? t("ux.rating_saved_tip_failed", { reason: String(res.data.tipError) }) : t("ux.thanks_rating"));
    }
    catch (e) { setNotice(getApiErrorMessage(e)); }
    finally { setRatingBusy(false); }
  };
  const saveFinishedPlace = async (label: "Home" | "Work") => {
    if (!finished) return;
    try { await placesApi.save({ label, ...finished.destination }); setNotice(t("ux.saved_as", { label: t(label === "Home" ? "trip.home" : "trip.work") })); }
    catch (e) { setNotice(getApiErrorMessage(e)); }
  };

  // ─── Map content ───────────────────────────────────────────────────────────
  const route = useMemo(() => {
    if (ride && driverPoint && driverRoute) return driverRoute.points;
    const encoded = routeInfo?.encodedPolyline || options?.find((o) => o.vehicleType === "motor")?.encodedPolyline;
    if (destination) return encoded ? decodePolyline(encoded) : [pickup, destination];
    if (ride) return [ride.pickup, ride.destination];
    return [];
  }, [options, routeInfo, destination?.latitude, ride?._id, driverRoute, Boolean(driverPoint)]);
  const mapDrivers = ride && driverPoint
    ? [{ ...driverPoint, id: "assigned", heading: ride.driver?.lastLocation?.heading ?? null, label: ride.driver?.firstName, highlight: true, color: "#84cc16" }]
    : searchingDrivers ? nearby.map((d) => ({ ...d, tappable: !ride, selected: d.id === vehicleId })) : [];
  const mapCenter = ride ? (onTrip && driverPoint ? driverPoint : ride.pickup) : pickup;
  const [recenter, setRecenter] = useState(0);
  const fitKey = ride
    ? `ride:${ride._id}:${ride.rideStatus}:${driverPoint ? 1 : 0}:${recenter}`
    : `plan:${gps ? 1 : 0}:${nearby.length ? 1 : 0}:${pickupOverride ? `${pickupOverride.latitude},${pickupOverride.longitude}` : ""}:${destination ? `${destination.latitude},${destination.longitude}` : ""}:${route.length > 2 ? 1 : 0}:${recenter}`;
  const onMarkerPress = (id: string) => {
    if (ride || !id.startsWith("driver:")) return;
    setVehicleId(id.slice("driver:".length));
  };
  // Close the card once the vehicle leaves the map or a trip starts.
  useEffect(() => {
    if (vehicleId && (ride || !nearby.some((d) => d.id === vehicleId))) setVehicleId(null);
  }, [vehicleId, ride?._id, nearby]);
  // The tap that opened this screen (e.g. "Get a ride" on the web) can land on the map as it
  // appears and drop a pin nobody chose. Ignore map taps for a moment after opening.
  const openedAt = useRef(Date.now());
  const onMapPress = async (point: Point) => {
    if (ride || Date.now() - openedAt.current < 800) return;
    if (vehicleId) { setVehicleId(null); return; }
    if (pickOnMap) {
      setPickOnMap(false);
      setPickupOverride({ name: await nameForPoint(point, t("ux.pinned_pickup")), ...point });
      return;
    }
    setDestination({ name: await nameForPoint(point, t("ux.pinned_location")), ...point });
  };

  // ─── Bottom sheet ──────────────────────────────────────────────────────────
  const layout = useWideLayout();
  const [sheetHeight, setSheetHeight] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Draggable sheet: pull the handle down to uncover the map, up to see more of the form.
  // The drag sets the sheet's maximum height; a short panel simply stays its own size.
  const { height: windowHeight } = useWindowDimensions();
  const sheetMax = Math.round(windowHeight * 0.88);
  // Choosing a ride needs more room (vehicle, price, payment, Request); the map stays visible above.
  const sheetDefault = Math.round(windowHeight * (destination && !ride && !retry ? 0.84 : 0.68));
  const PEEK = 64 + Math.max(insets.bottom, 16);
  const sheetLimit = useRef(new Animated.Value(sheetDefault)).current;
  const dragStart = useRef(0);
  const measured = useRef(0);
  measured.current = sheetHeight;
  const bounds = useRef({ PEEK, sheetMax, sheetDefault });
  bounds.current = { PEEK, sheetMax, sheetDefault };
  const snapTo = (value: number) => {
    setCollapsed(value <= bounds.current.PEEK);
    Animated.spring(sheetLimit, { toValue: value, useNativeDriver: false, bounciness: 0, speed: 18 }).start();
  };
  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderGrant: () => {
      dragStart.current = measured.current || bounds.current.sheetDefault;
      sheetLimit.stopAnimation();
      setCollapsed(false);
    },
    onPanResponderMove: (_e, g) => {
      const { PEEK: peek, sheetMax: max } = bounds.current;
      sheetLimit.setValue(Math.min(max, Math.max(peek, dragStart.current - g.dy)));
    },
    onPanResponderRelease: (_e, g) => {
      const { PEEK: peek, sheetMax: max } = bounds.current;
      const end = Math.min(max, Math.max(peek, dragStart.current - g.dy));
      // A flick or a drag close to the bottom tucks the sheet away; otherwise it stays where it was left.
      if (g.vy > 1.2 || end < peek + 80) snapTo(peek);
      else if (g.vy < -1.2) snapTo(max);
      else sheetLimit.setValue(end);
    },
    onPanResponderTerminationRequest: () => false,
  })).current;
  const toggleSheet = () => snapTo(collapsed ? bounds.current.sheetDefault : bounds.current.PEEK);
  useEffect(() => {
    setCollapsed(false);
    sheetLimit.setValue(bounds.current.sheetDefault);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [ride?.rideStatus, Boolean(destination)]);
  const s = styles(colors);
  const mapPadding = layout.wide
    ? { top: 90, left: layout.panelWidth + 48, right: 60, bottom: 60 }
    : { top: insets.top + 80, left: 40, right: 40, bottom: sheetHeight + 30 };
  const etaText = ride && eta && driverTarget ? (
    toPickup
      ? ride.rideStatus === "arrived" || ride.rideStatus === "start_requested" ? t("live.driver_arrived")
        : eta.km <= 0.3 ? t("live.driver_arriving") : t("live.driver_away", { km: eta.km.toFixed(1), min: String(eta.min) })
      : t("live.to_destination", { km: eta.km.toFixed(1), min: String(eta.min) })
  ) : "";
  const arriving = toPickup && Boolean(eta && (eta.km <= 0.3 || ride?.rideStatus === "arrived" || ride?.rideStatus === "start_requested"));
  const summary = ride ? `${ride.rideStatus === "searching" ? t("trip.finding") : ride.driver?.firstName ?? ""} · ${ride.destination.name}` : destination ? destination.name : t("trip.where_to");

  const panel = (
    <>
      {trip.loading ? <ActivityIndicator color={colors.primary} style={{ padding: 32 }} />
        : ride?.rideStatus === "searching" || ride?.rideStatus === "requested" ? (
          <SearchingPanel ride={ride} notifiedDrivers={trip.notifiedDrivers} offers={trip.offers} onNotified={trip.setNotifiedDrivers} onDismissOffer={trip.dismissOffer} onChanged={trip.refresh} onCancel={() => setCancelOpen(true)} />
        ) : ride ? (
          <TripPanel ride={ride} momoAvailable={momoAvailable} etaMin={toPickup && eta ? eta.min : null} onChanged={trip.refresh} onCancel={() => { setCancelError(""); setCancelOpen(true); }} onSos={() => setSosOpen(true)} />
        ) : retry ? (
          <RetryPanel reason={retry.reason} destinationName={retry.trip.destination.name} fare={retry.trip.choice.offer} maxFare={retry.maxFare} busy={submitting} error={retryError}
            onRetry={(fare) => void retryRide(fare)} onChange={changeRetryTrip} onClose={() => setRetry(null)} />
        ) : destination ? (
          <>
            {verifyPrompt && verification.needs ? <VerifyToRideCard needs={verification.needs} onBack={() => setVerifyPrompt(false)} /> : null}
            {/* Kept mounted while verifying, so the chosen vehicle and price are still there afterwards. */}
            <View style={{ display: verifyPrompt && verification.needs ? "none" : "flex" }}>
              <TripOptionsPanel key={`${destination.latitude},${destination.longitude}`} initialVehicleType={restoredVehicle as any} guest={guest} destinationName={destination.name} pickupName={pickupOverride ? pickup.name : `${t("trip.current_location")} · ${pickup.name}`} rideType={rideType} options={options} optionsError={optionsError} walletBalance={walletBalance}
                preferredPayment={user?.preferredPayment === "WALLET" ? "wallet" : "cash"} submitting={submitting} submitError={requestError}
                chosenDriver={chosenDriver ? { name: chosenDriver.name, vehicleType: chosenDriver.vehicleType === "car" ? "car" : "motor" } : null} onClearDriver={() => setChosenDriver(null)}
                onBack={() => setDestination(null)} onChangePickup={() => setPickOnMap(true)} onTopUp={openWallet} onSubmit={request} />
            </View>
          </>
        ) : (
          <WhereToPanel guest={guest} pickup={pickup} pickupIsGps={!pickupOverride} near={gps ?? KIGALI} rideType={rideType} walletBalance={walletBalance} onRideType={setRideType} onPickup={setPickupOverride}
            onPickPickupOnMap={() => setPickOnMap(true)} onDestination={setDestination} onTopUp={openWallet} onNotice={setNotice}
            chosenDriverName={chosenDriver?.name ?? null} onFindDriver={() => (guest ? setSignUpReason("account") : setFindDriverOpen(true))} onClearDriver={() => setChosenDriver(null)} />
        )}
    </>
  );
  const locationBanner = locationIssue ? (
    <View accessibilityRole="alert" style={[s.banner, layout.wide ? s.bannerWide : { top: insets.top + 64 }]}>
      <Feather name="alert-triangle" size={16} color="#fff" />
      <Text style={s.bannerText}>{t(locationIssue === "denied" ? "live.location_denied" : locationIssue === "insecure" ? "live.location_insecure" : "live.location_off")}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={live.retry}><Text style={[s.bannerText, { textDecorationLine: "underline", flex: 0 }]}>{t("drive.retry")}</Text></TouchableOpacity>
    </View>
  ) : null;
  const pickBanner = pickOnMap && !ride ? (
    <View accessibilityRole="alert" style={[s.pickBanner, layout.wide ? s.bannerWide : { top: insets.top + 64 }]}>
      <Feather name="map-pin" size={16} color="#fff" />
      <Text style={s.bannerText}>{t("ux.tap_map_pickup")}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={() => setPickOnMap(false)}><Text style={[s.bannerText, { textDecorationLine: "underline", flex: 0 }]}>{t("cancel")}</Text></TouchableOpacity>
    </View>
  ) : null;
  const noticeToast = notice ? (
    <View accessibilityLiveRegion="polite" pointerEvents="none" style={[s.toast, layout.wide ? s.bannerWide : { top: insets.top + (pickBanner || locationBanner ? 120 : 64) }]}>
      <Feather name="check-circle" size={16} color="#fff" />
      <Text style={s.bannerText}>{notice}</Text>
    </View>
  ) : null;
  const vehicleCard = vehicleId && !ride ? (
    <View style={layout.wide ? [s.bannerWide, { position: "absolute", top: 80 }] : { position: "absolute", left: 16, right: 16, bottom: sheetHeight + 72 }}>
      <VehicleCard driverId={vehicleId} onClose={() => setVehicleId(null)} />
    </View>
  ) : null;
  const findDriverSheet = (
    <FindDriverSheet visible={findDriverOpen} onClose={() => setFindDriverOpen(false)} onBook={(driver) => {
      setChosenDriver(driver);
      setFindDriverOpen(false);
      setRideType("ride");
      setNotice(t("fd.chosen", { name: driver.name }));
    }} />
  );
  const driversChip = !ride && !destination ? (
    <View style={s.chip}>
      <View style={[s.chipDot, { backgroundColor: nearby.length ? colors.success : colors.textTertiary }]} />
      <Text style={s.chipText}>{nearby.length ? t("live.drivers_nearby", { count: String(nearby.length) }) : t("live.no_drivers_nearby")}</Text>
    </View>
  ) : null;
  const etaCard = etaText ? (
    <View accessibilityLiveRegion="polite" style={[s.etaCard, arriving && { backgroundColor: colors.success }]}>
      <Feather name={arriving ? "bell" : toPickup ? "navigation" : "flag"} size={18} color={arriving ? "#fff" : colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={[s.etaTitle, arriving && { color: "#fff" }]} numberOfLines={1}>{etaText}</Text>
        {toPickup && !arriving ? <Text style={s.etaSub} numberOfLines={1}>{t("live.driver_coming")}{ride?.driver?.plate && ride.driver.plate !== "N/A" ? ` · ${ride.driver.plate}` : ""}</Text> : null}
      </View>
    </View>
  ) : null;
  const locateButton = (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("live.locate_me")} style={s.roundBtn} onPress={() => { if (!gps) live.retry(); setRecenter((n) => n + 1); }}>
      <Feather name="crosshair" size={20} color={gps ? colors.primary : colors.textSecondary} />
    </TouchableOpacity>
  );
  const map = (
    <MapCanvas center={mapCenter} me={gps} pickup={ride || pickupOverride ? { ...(ride ? ride.pickup : pickup), label: t("live.pickup") } : null}
      destination={ride ? { ...ride.destination, label: ride.destination.name } : destination ? { ...destination, label: destination.name } : null}
      route={route} drivers={mapDrivers} onPress={onMapPress} onMarkerPress={onMarkerPress} fitKey={fitKey} padding={mapPadding} zoomControls={layout.wide} fitDrivers={!ride && !destination} />
  );

  // Cancel, SOS and rating sheets: needed by both the phone and the wide layout.
  const sheets = (
    <>
        <CancelSheet visible={cancelOpen} busy={cancelBusy} error={cancelError} onKeep={() => setCancelOpen(false)} onConfirm={cancel} />
        <SosSheet visible={sosOpen} busy={sosBusy} hasContacts={Boolean(user?.emergencyContacts?.length)} onClose={() => setSosOpen(false)} onSend={sendSos} />
        <RatingSheet
          visible={finished?.rideStatus === "completed" && !finished.passengerRating}
          driverName={finished?.driver?.firstName || t("ux.your_driver")}
          fare={finished?.fare || 0}
          walletBalance={walletBalance}
          busy={ratingBusy}
          onSkip={trip.clearFinished}
          onSubmit={rate}
          onSavePlace={saveFinishedPlace}
        />
    </>
  );

  const signInButton = (
    <TouchableOpacity accessibilityRole="button" onPress={() => setSignUpReason("account")} style={s.signInBtn}>
      <Feather name="user" size={16} color="#fff" />
      <Text style={s.signInText}>{t("gs.sign_in")}</Text>
    </TouchableOpacity>
  );
  const signUpSheet = <SignUpSheet visible={signUpReason !== null} reason={signUpReason ?? "book"} onClose={() => setSignUpReason(null)} />;

  if (layout.wide) {
    return (
      <View style={s.container}>
        {map}
        <View style={[s.sidePanel, { width: layout.panelWidth }]}>
          <View style={s.panelHeader}>
            {guest ? null : (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ride.open_profile")} style={s.roundBtnFlat} onPress={() => router.push("/(passenger)/profile")}>
                {user?.avatarUrl ? <Image source={{ uri: user.avatarUrl }} style={s.avatar} /> : <Feather name="user" size={20} color={colors.primary} />}
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }}>
              <Text style={s.panelTitle} numberOfLines={1}>{user?.firstName ? t("live.hi", { name: user.firstName }) : "MOTA"}</Text>
              {driversChip ? <Text style={s.panelSub}>{nearby.length ? t("live.drivers_nearby", { count: String(nearby.length) }) : t("live.no_drivers_nearby")}</Text> : null}
            </View>
            {guest ? signInButton : (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.open_my_rides")} style={s.roundBtnFlat} onPress={() => router.push("/(passenger)/rides")}>
                <Feather name="list" size={20} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
          </View>
          {etaCard ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>{etaCard}</View> : null}
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
            {panel}
            {!ride ? <GetAppCard variant="compact" audience="client" dismissId="rider-home" style={{ marginTop: 16 }} /> : null}
          </ScrollView>
        </View>
        {locationBanner}
        {pickBanner}
        {noticeToast}
        {vehicleCard}
        {findDriverSheet}
        {signUpSheet}
        <View style={s.wideMapButtons}>{locateButton}</View>
        {sheets}
      </View>
    );
  }

  return (
    <View style={s.container}>
      {map}

      <View style={[s.topBar, { top: insets.top + 10 }]}>
        {guest ? <View style={{ width: 46 }} /> : (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ride.open_profile")} style={s.roundBtn} onPress={() => router.push("/(passenger)/profile")}>
            {user?.avatarUrl ? <Image source={{ uri: user.avatarUrl }} style={s.avatar} /> : <Feather name="user" size={20} color={colors.primary} />}
          </TouchableOpacity>
        )}
        <View style={{ flex: 1, alignItems: "center", paddingHorizontal: 8 }}>{driversChip}</View>
        {guest ? signInButton : (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("ux.open_my_rides")} style={s.roundBtn} onPress={() => router.push("/(passenger)/rides")}>
            <Feather name="list" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        )}
      </View>
      {locationBanner}
      {pickBanner}
      {noticeToast}

      <View style={[s.floating, { bottom: sheetHeight + 12 }]} pointerEvents="box-none">
        <View style={{ flex: 1 }}>{etaCard}</View>
        {locateButton}
      </View>
      {vehicleCard}
      {findDriverSheet}
      {signUpSheet}

      <Animated.View onLayout={(e: LayoutChangeEvent) => setSheetHeight(e.nativeEvent.layout.height)} style={[s.sheet, { maxHeight: sheetLimit, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View {...drag.panHandlers} style={s.dragZone}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={collapsed ? t("ux.expand_panel") : t("ux.collapse_panel")} accessibilityHint={t("ux.drag_hint")} onPress={toggleSheet} style={s.handleArea}>
            <View style={s.handle} />
            {collapsed ? <Text style={s.collapsedText} numberOfLines={1}>{summary}</Text> : null}
          </TouchableOpacity>
        </View>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1, display: collapsed ? "none" : "flex" }} contentContainerStyle={{ paddingBottom: 8 }}>
          {panel}
        </ScrollView>
      </Animated.View>

      {sheets}
    </View>
  );
}

const styles = (c: ReturnType<typeof useTheme>["colors"]) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center" },
  roundBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.backgroundCard, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, elevation: 4, overflow: "hidden" },
  avatar: { width: 46, height: 46 },
  banner: { position: "absolute", left: 16, right: 16, backgroundColor: "#B45309", borderRadius: 12, padding: 10, flexDirection: "row", gap: 8, alignItems: "center" },
  bannerText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 12, flex: 1 },
  pickBanner: { position: "absolute", left: 16, right: 16, backgroundColor: c.primary, borderRadius: 12, padding: 12, flexDirection: "row", gap: 8, alignItems: "center" },
  toast: { position: "absolute", left: 16, right: 16, backgroundColor: "#111827", borderRadius: 12, padding: 12, flexDirection: "row", gap: 8, alignItems: "center", opacity: 0.95 },
  bannerWide: { top: 16, left: undefined, right: 16, width: 380 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: c.backgroundCard, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 6, elevation: 3 },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: c.textPrimary, fontFamily: "Inter_600SemiBold", fontSize: 12 },
  floating: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "flex-end", gap: 10 },
  etaCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.backgroundCard, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 8, elevation: 5 },
  etaTitle: { color: c.textPrimary, fontFamily: "Inter_700Bold", fontSize: 14 },
  etaSub: { color: c.textSecondary, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },
  sidePanel: { position: "absolute", left: 16, top: 16, bottom: 16, backgroundColor: c.backgroundCard, borderRadius: 24, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 18, elevation: 12 },
  panelHeader: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  panelTitle: { color: c.textPrimary, fontFamily: "Inter_700Bold", fontSize: 18 },
  panelSub: { color: c.textSecondary, fontFamily: "Inter_500Medium", fontSize: 12, marginTop: 2 },
  signInBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: c.primary, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, elevation: 4 },
  signInText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  roundBtnFlat: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.backgroundElevated, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  wideMapButtons: { position: "absolute", right: 16, bottom: 110, gap: 10 },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden", maxWidth: 640, marginHorizontal: "auto", backgroundColor: c.backgroundCard, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, elevation: 12 },
  dragZone: { cursor: "grab", touchAction: "none" } as any,
  handleArea: { alignItems: "center", paddingTop: 10, paddingBottom: 14, minHeight: 40 },
  handle: { width: 44, height: 5, borderRadius: 3, backgroundColor: c.border },
  collapsedText: { marginTop: 8, color: c.textPrimary, fontFamily: "Inter_600SemiBold" },
});
