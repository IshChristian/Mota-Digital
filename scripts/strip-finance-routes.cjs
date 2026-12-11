// Runs on EAS after install (package.json "eas-build-post-install").
// Unless EXPO_PUBLIC_FINANCE=on, it deletes the loans, savings, send-money and finance-consent
// screens so they are not in the app at all: Google Play rejects a build that only hides them.
// It only touches files on the EAS build machine, never a local checkout.
const fs = require("fs");
const path = require("path");

const ROUTES = [
  "app/loans.tsx",
  "app/send-money.tsx",
  "app/finance-consent.tsx",
  "app/(driver)/savings.tsx",
];

if (process.env.EXPO_PUBLIC_FINANCE === "on") {
  console.log("[strip-finance-routes] EXPO_PUBLIC_FINANCE=on: keeping the finance screens.");
} else if (process.env.EAS_BUILD !== "true" && process.env.STRIP_FINANCE !== "1") {
  console.log("[strip-finance-routes] Not an EAS build: nothing removed.");
} else {
  for (const route of ROUTES) {
    const file = path.join(__dirname, "..", route);
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      console.log(`[strip-finance-routes] removed ${route}`);
    }
  }
}
