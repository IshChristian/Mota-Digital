/** A Rwandan national ID number is 16 digits; people often type it with spaces. */
export const cleanIdNumber = (value: string) => String(value || "").replace(/[\s-]/g, "");
export const isValidIdNumber = (value: string) => /^\d{16}$/.test(cleanIdNumber(value));
