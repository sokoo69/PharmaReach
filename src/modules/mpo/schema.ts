import type { DoctorClass, Weekday } from "@/modules/doctors/schema";
import type { TourPlanStatus } from "@/modules/tour-plans/schema";

/** Everything the MPO app keeps offline, fetched in one request (GET /api/v1/me/offline-bundle). */
export type OfflineBundle = {
  userId: string;
  tenantId: string;
  /** ISO time the server built it. */
  generatedAt: string;
  doctors: OfflineDoctor[];
  products: OfflineProduct[];
  /** Pharmacies in the user's territory scope, with credit, for order taking. */
  pharmacies: OfflinePharmacy[];
  today: OfflineDayPlan;
  /** Company GPS rules, for the check-in preview (the server re-checks). */
  rules: { radiusM: number; maxAccuracyM: number; photoRequired: boolean; sampleLimit: number };
  /** The MPO's own sample stock (non-zero, not expired). */
  sampleStock: OfflineSampleLine[];
};

export type OfflineSampleLine = {
  batchId: string;
  batchNo: string;
  expiry: string;
  productId: string;
  productName: string;
  qty: number;
};

export type OfflineDoctor = {
  id: string;
  name: string;
  specialty: string;
  degree: string;
  doctorClass: DoctorClass;
  territoryCode: string;
  chambers: {
    id: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    hours: { days: Weekday[]; from: string; to: string }[];
  }[];
};

export type OfflinePharmacy = {
  id: string;
  name: string;
  address: string;
  territoryCode: string;
  status: "ACTIVE" | "INACTIVE" | "BLOCKED";
  /** Decimal strings, as of the last sync. */
  creditLimit: string;
  dueAmount: string;
};

export type OfflineProduct = {
  id: string;
  code: string;
  name: string;
  /** Decimal string. */
  price: string;
  isFocus: boolean;
};

export type OfflineDayPlan = {
  /** Dhaka day "YYYY-MM-DD". */
  date: string;
  planStatus: TourPlanStatus | null;
  items: {
    /** TourPlanItem id: the DCR check-in will link to it (Dcr.planItemId). */
    id: string;
    kind: "DOCTOR" | "PHARMACY";
    targetId: string;
    name: string;
    detail: string;
    doctorClass: DoctorClass | null;
    /** Pharmacy location (doctor chambers are in `doctors`). */
    lat: number | null;
    lng: number | null;
  }[];
};
