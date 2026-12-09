// MOTA contact details, the same as on the website.
// 0733 700 075 takes calls. 0791 364 641 is WhatsApp only: never call it, always open WhatsApp.
export const SUPPORT_CALL_PHONE = process.env.EXPO_PUBLIC_SUPPORT_CALL_PHONE || "+250733700075";
export const SUPPORT_WHATSAPP = process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP || "250791364641";
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL_ADDRESS || "tiangroupinnovation@gmail.com";
export const SUPPORT_WHATSAPP_URL = `https://wa.me/${SUPPORT_WHATSAPP}`;
/** "+250733700075" → "0733 700 075" */
export const localPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "").replace(/^250/, "0");
  return digits.length === 10 ? `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : phone;
};
// Online meeting for HomeMove (30-minute video call), as on the website's /move/ page.
export const HOMEMOVE_MEETING_URL = "https://calendly.com/tiangroupinnovation/30min";
export const HOMEMOVE_VISIT_FEE_RWF = 10000;
