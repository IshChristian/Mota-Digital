// Turns server and network errors into words a driver or passenger understands.
// Technical text (routes, status codes, database errors, field names) is never shown.

export const SUPPORT_LINE = "0733 700 075";

export const NETWORK_MESSAGE = "We can't reach MOTA right now. Check your internet connection and try again.";
export const UPDATING_MESSAGE = "This part of MOTA is being updated. Your progress is kept; please try again a little later.";
export const SERVER_MESSAGE = `Something went wrong on our side. Please try again in a moment. If it keeps happening, call MOTA support on ${SUPPORT_LINE}.`;

const TECHNICAL = [
  /^route\s+\S+\s+\S+\s+not found/i,
  /\bcannot (get|post|put|patch|delete)\b/i,
  /request failed with status code/i,
  /timeout of \d+ms/i,
  /\b(E11000|ECONN\w*|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)\b/,
  /cast to \w+ failed|objectid|validation failed|is not a valid enum|duplicate key/i,
  /\b(TypeError|ReferenceError|SyntaxError|MongoServerError|MongooseError)\b/,
  /cannot read propert|is not a function|undefined|\bnull\b/i,
  /^(server error|internal server error|authentication error|bad request|not found|forbidden)\.?$/i,
  /<html|<!doctype/i,
];

/** "transportPermitNumber" → "transport permit number" (field names the server sometimes lists). */
const humanizeFields = (text: string) =>
  text.replace(/\b[a-z]+(?:[A-Z][a-z0-9]*)+\b/g, (word) => word.replace(/([A-Z])/g, " $1").toLowerCase());

/** "Contact admin" and friends become "contact MOTA support": users never deal with an "admin". */
const supportWording = (text: string) =>
  text
    .replace(/\b(contact|ask|call)\s+(an?\s+|the\s+|your\s+)?(admin|administrator)s?\b/gi, (_m, verb: string) => `${verb} MOTA support`)
    .replace(/\b(an?\s+|the\s+)?(admin|administrator)s?\b/gi, "MOTA support");

export function friendlyMessage(status: number | undefined, message: unknown, networkError = false): string {
  if (networkError) return NETWORK_MESSAGE;
  const text = typeof message === "string" ? message.trim() : "";
  if (!text || TECHNICAL.some((pattern) => pattern.test(text))) {
    return status === 404 ? UPDATING_MESSAGE : SERVER_MESSAGE;
  }
  if (status && status >= 500 && text.length > 160) return SERVER_MESSAGE;
  return supportWording(humanizeFields(text));
}
