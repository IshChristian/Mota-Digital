// Google sign-in on Android and iOS. Returns Google's ID token, which the backend checks
// (POST /api/auth/google). The web build uses googleSignIn.web.ts instead.
import { GoogleSignin, isSuccessResponse, statusCodes } from "@react-native-google-signin/google-signin";

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";

/** The button is only shown when MOTA's Google client is set up for this build. */
export const googleSignInAvailable = Boolean(WEB_CLIENT_ID);

let configured = false;

/** Resolves with the ID token, or null when the person closed the Google window. Throws on real errors. */
// The labels are used by the web overlay only; phones show Google's own window.
export async function getGoogleIdToken(_labels?: { title: string; cancel: string }): Promise<string | null> {
  if (!googleSignInAvailable) throw new Error("Google sign-in isn't set up yet.");
  if (!configured) {
    GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, ...(IOS_CLIENT_ID ? { iosClientId: IOS_CLIENT_ID } : {}) });
    configured = true;
  }
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Always show the account chooser, so someone with two Google accounts can pick.
    await GoogleSignin.signOut().catch(() => {});
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    if (!response.data.idToken) throw new Error("Google didn't return a sign-in token. Try again.");
    return response.data.idToken;
  } catch (error: any) {
    if (error?.code === statusCodes.SIGN_IN_CANCELLED || error?.code === statusCodes.IN_PROGRESS) return null;
    if (error?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new Error("Google Play services are needed to continue with Google.");
    throw error;
  }
}
