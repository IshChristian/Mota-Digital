// What each step of driver verification asks for. Kept free of React so it can be tested.
export const STEP_COUNT = 3;

export const DRIVER_KINDS = {
  private_car: { category: "private", vehicleType: "car", icon: "user" },
  taxi_car: { category: "public", vehicleType: "car", icon: "truck" },
  moto_taxi: { category: "public", vehicleType: "moto", icon: "zap" },
} as const;
export type DriverKind = keyof typeof DRIVER_KINDS;

type Form = Record<string, string | undefined>;

/** Which of the three choices the saved answers match (null until the driver picks one). */
export function driverKindOf(form: Form): DriverKind | null {
  if (form.vehicleType === "moto") return "moto_taxi";
  if (form.vehicleType === "car" && form.driverCategory === "private") return "private_car";
  if (form.vehicleType === "car" && form.driverCategory === "public") return "taxi_car";
  return null;
}

const STEP_FIELDS = [
  ["nationalIdNumber", "nationalIdFront", "nationalIdBack", "selfie"],
  ["drivingLicenseNumber", "drivingLicenseDocument", "drivingLicenseExpiresAt"],
  ["vehicleType", "plateNumber", "powertrain", "vehicleRegistrationDocument", "insuranceDocument", "insuranceExpiresAt"],
];
const PERMIT_FIELDS = ["transportPermitNumber", "transportPermitDocument", "transportPermitExpiresAt"];

/** The fields still empty on this step. Taxi and moto drivers also need their transport permit. */
export function missingForStep(step: number, form: Form): string[] {
  const kind = driverKindOf(form);
  const fields = step === 2 && kind && DRIVER_KINDS[kind].category === "public" ? [...STEP_FIELDS[2], ...PERMIT_FIELDS] : STEP_FIELDS[step] || [];
  const missing = fields.filter((key) => !String(form[key] || "").trim());
  if (step === 2 && !kind && !missing.includes("vehicleType")) missing.unshift("vehicleType");
  return missing;
}

/** Where a returning driver continues: the first step with something missing. */
export function firstIncompleteStep(form: Form): number {
  for (let step = 0; step < STEP_COUNT; step++) if (missingForStep(step, form).length) return step;
  return STEP_COUNT - 1;
}

/** Optional documents a driver can add later, from the home screen or settings. */
export const EXTRA_DOCUMENTS = [
  { doc: "technicalInspectionDocument", expiry: "technicalInspectionExpiresAt", privateOnly: false },
  { doc: "vocationalCardDocument", expiry: "vocationalCardExpiresAt", privateOnly: false },
  { doc: "transportPermitDocument", expiry: "transportPermitExpiresAt", privateOnly: true },
] as const;
