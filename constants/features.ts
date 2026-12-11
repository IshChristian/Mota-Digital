// Features that are built but not launched yet. Flip to true to show them again.

/** Parcel delivery: the Ride / Parcel switch on the passenger's "Where to?" panel. */
export const PARCEL_DELIVERY_ENABLED = false;

/**
 * Loans, savings and send-money (peer-to-peer transfers). Off unless the build sets
 * EXPO_PUBLIC_FINANCE=on: Google Play does not allow them from a personal developer account.
 * The Play build also drops their screens (scripts/strip-finance-routes.cjs).
 * Fuel vouchers and MoMo ride payments are not part of this switch.
 */
export const FINANCE_ENABLED = process.env.EXPO_PUBLIC_FINANCE === "on";
