// Google sign-in in the browser with Google Identity Services (no extra package).
// Returns Google's ID token, which the backend checks (POST /api/auth/google).
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const SCRIPT = "https://accounts.google.com/gsi/client";

export const googleSignInAvailable = Boolean(WEB_CLIENT_ID);

let loading: Promise<any> | null = null;
function loadGoogle(): Promise<any> {
  const w = window as any;
  if (w.google?.accounts?.id) return Promise.resolve(w.google);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      tag.src = SCRIPT;
      tag.async = true;
      tag.onload = () => (w.google?.accounts?.id ? resolve(w.google) : reject(new Error("Google sign-in didn't load.")));
      tag.onerror = () => { loading = null; reject(new Error("Google sign-in couldn't load. Check your connection.")); };
      document.head.appendChild(tag);
    });
  }
  return loading;
}

/**
 * Opens Google's account chooser in a small overlay with Google's own button (browsers block
 * pop-ups that are not started by a click on it). Resolves with the ID token, or null if closed.
 */
export async function getGoogleIdToken(labels: { title: string; cancel: string } = { title: "Continue with Google", cancel: "Cancel" }): Promise<string | null> {
  if (!googleSignInAvailable) throw new Error("Google sign-in isn't set up yet.");
  const google = await loadGoogle();
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:24px";
    const card = document.createElement("div");
    card.style.cssText = "background:#fff;border-radius:20px;padding:24px;display:flex;flex-direction:column;align-items:center;gap:16px;font-family:Inter,system-ui,sans-serif;max-width:360px;width:100%";
    const title = document.createElement("div");
    title.textContent = labels.title;
    title.style.cssText = "font-weight:700;font-size:18px;color:#111";
    const slot = document.createElement("div");
    const close = document.createElement("button");
    close.textContent = labels.cancel;
    close.style.cssText = "border:0;background:none;color:#555;font-size:15px;cursor:pointer;padding:8px";
    card.append(title, slot, close);
    overlay.append(card);
    document.body.append(overlay);

    let done = false;
    const finish = (token: string | null) => {
      if (done) return;
      done = true;
      overlay.remove();
      resolve(token);
    };
    close.onclick = () => finish(null);
    overlay.onclick = (e) => { if (e.target === overlay) finish(null); };
    google.accounts.id.initialize({
      client_id: WEB_CLIENT_ID,
      callback: (res: { credential?: string }) => finish(res.credential || null),
      ux_mode: "popup",
      auto_select: false,
    });
    google.accounts.id.renderButton(slot, { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 280 });
  });
}
