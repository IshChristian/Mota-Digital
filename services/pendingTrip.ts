import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Place } from "@/services/api";

/**
 * The trip a guest planned before signing up (pickup, destination, ride type, vehicle). Kept for
 * half an hour so that after sign-up, the passenger lands back on the same trip and only has to
 * tap Request. Stored on the device only.
 */
export type PendingTrip = {
  pickup: Place | null; // null: the passenger's GPS position at the time
  destination: Place;
  rideType: "ride" | "parcel";
  vehicleType?: string;
  savedAt: number;
};

const KEY = "mota.pendingTrip";
const MAX_AGE_MS = 30 * 60 * 1000;

export async function savePendingTrip(trip: Omit<PendingTrip, "savedAt">) {
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ ...trip, savedAt: Date.now() })); } catch { /* Losing it only means choosing the destination again. */ }
}

/** Returns the saved trip once, then forgets it. */
export async function takePendingTrip(): Promise<PendingTrip | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const trip = JSON.parse(raw) as PendingTrip;
    if (!trip?.destination || Date.now() - Number(trip.savedAt) > MAX_AGE_MS) return null;
    return trip;
  } catch {
    return null;
  }
}
