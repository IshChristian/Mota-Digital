// Holds a new person's Google sign-in between the Google window and the "add your phone" step,
// so the ID token never goes into a URL. It lives in memory only and is cleared once used.
export type PendingGoogleSignup = {
  idToken: string;
  role: "client" | "driver";
  profile: { email?: string; firstName?: string; lastName?: string };
};

let pending: PendingGoogleSignup | null = null;

export const setPendingGoogleSignup = (value: PendingGoogleSignup | null) => { pending = value; };
export const getPendingGoogleSignup = () => pending;
