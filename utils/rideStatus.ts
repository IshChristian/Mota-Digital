// Ride statuses in words a passenger reads (never raw codes like "IN_PROGRESS").
export const RIDE_STATUSES = [
  "requested", "searching", "scheduled", "accepted", "approaching", "arrived", "start_requested",
  "in_progress", "stop_requested", "awaiting_payment", "completed", "cancelled", "expired",
] as const;

/** The translation key for a ride status; unknown statuses fall back to "in progress"-style wording. */
export const rideStatusKey = (status?: string | null) =>
  (RIDE_STATUSES as readonly string[]).includes(String(status)) ? `ux.status_${status}` : "ux.status_in_progress";

/** Green when done, red when it didn't happen, amber while it is still going. */
export const rideStatusTone = (status?: string | null): "success" | "error" | "warning" =>
  status === "completed" ? "success" : status === "cancelled" || status === "expired" ? "error" : "warning";
