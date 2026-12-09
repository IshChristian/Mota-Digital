export type Release = {
  version: string | null;
  minVersion?: string | null;
  message?: string | null;
  playStoreUrl?: string | null;
  appStoreUrl?: string | null;
  downloaderUrl?: string | null;
  websiteUrl?: string | null;
};

const SEMVER = /^\d+\.\d+\.\d+$/;

/** True when `latest` is a higher x.y.z version than `installed`. */
export function isNewer(latest: string, installed: string) {
  if (!SEMVER.test(latest) || !SEMVER.test(installed)) return false;
  const a = latest.split(".").map(Number), b = installed.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** The store for this phone, falling back to the other links MOTA has set. */
export function storeLinkFor(release: Release, os: string) {
  const store = os === "ios" ? release.appStoreUrl : release.playStoreUrl;
  return store || release.downloaderUrl || release.websiteUrl || null;
}
