import { useQuery, useQueryClient } from "@tanstack/react-query";
import { driverApi } from "@/services/api";
import { useRealtimeEvent } from "@/hooks/useRealtime";

export type ActiveTrip = {
  _id: string;
  rideStatus: string;
  fare?: number;
  pickup?: { name?: string };
  destination?: { name?: string };
  passengerId?: { firstName?: string } | string;
};

export const ACTIVE_TRIP_KEY = ["driver-active-trip"];

/**
 * The trip this driver is on right now, if any, so the app can always bring them back to it
 * (after Back, a restart, or a notification opened from the lock screen).
 */
export function useDriverActiveTrip(enabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ACTIVE_TRIP_KEY,
    enabled,
    queryFn: async (): Promise<ActiveTrip | null> => {
      const res = await driverApi.getActiveRide();
      const ride = res.data?.activeRide ?? res.data?.data?.activeRide ?? null;
      return ride?._id ? ride : null;
    },
    refetchInterval: 20_000,
    staleTime: 5_000,
  });
  const refresh = () => void client.invalidateQueries({ queryKey: ACTIVE_TRIP_KEY });
  useRealtimeEvent("rideAssigned", refresh);
  useRealtimeEvent("rideUpdate", refresh);
  useRealtimeEvent("rideCompleted", refresh);
  return { trip: enabled ? query.data ?? null : null, refresh };
}
