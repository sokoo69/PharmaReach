import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";

export const DOCTOR_CLASSES = ["A", "B", "C"] as const;
export type DoctorClass = (typeof DOCTOR_CLASSES)[number];

/** Bangladesh work week order (starts Saturday). */
export const WEEKDAYS = ["SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Pins must fall inside Bangladesh (with a small margin), which catches swapped lat/lng. */
export const BD_BOUNDS = { minLat: 20.5, maxLat: 26.7, minLng: 88.0, maxLng: 92.7 } as const;
export const MAX_CHAMBERS = 5;
export const MAX_SLOTS = 7;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "invalid_time" });

export const hoursSlotSchema = z
  .object({
    days: z
      .array(z.enum(WEEKDAYS))
      .min(1)
      .max(7)
      .transform((d) => WEEKDAYS.filter((w) => d.includes(w))),
    from: time,
    to: time,
  })
  .refine((s) => s.from < s.to, { message: "time_order", path: ["to"] });
export type HoursSlot = z.output<typeof hoursSlotSchema>;

export const chamberSchema = z.object({
  /** Kept on update so later records (DCR) can point at a chamber; the server assigns new ids. */
  id: z.string().max(40).optional(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).default(""),
  lat: z.number().min(BD_BOUNDS.minLat).max(BD_BOUNDS.maxLat),
  lng: z.number().min(BD_BOUNDS.minLng).max(BD_BOUNDS.maxLng),
  hours: z.array(hoursSlotSchema).max(MAX_SLOTS).default([]),
});
export type ChamberInput = z.input<typeof chamberSchema>;
export type Chamber = Omit<z.output<typeof chamberSchema>, "id"> & { id: string };

const optionalDay = z
  .string()
  .refine((v) => v === "" || isIsoDay(v), { message: "invalid_date" })
  .nullish()
  .transform((v) => v || null);

export const doctorInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  specialty: z.string().trim().min(2).max(80),
  degree: z.string().trim().min(2).max(160),
  doctorClass: z.enum(DOCTOR_CLASSES),
  birthday: optionalDay,
  anniversary: optionalDay,
  territoryId: z.string().min(1).max(40),
  chambers: z.array(chamberSchema).min(1).max(MAX_CHAMBERS),
});
export type DoctorInput = z.input<typeof doctorInputSchema>;
export type DoctorData = z.output<typeof doctorInputSchema>;

export const doctorListQuerySchema = listQuerySchema.extend({
  doctorClass: z.enum(DOCTOR_CLASSES).optional(),
  specialty: z.string().trim().max(80).optional(),
  territoryId: z.string().max(40).optional(),
});
export type DoctorListQuery = z.output<typeof doctorListQuerySchema>;

export type DoctorDto = {
  id: string;
  name: string;
  specialty: string;
  degree: string;
  doctorClass: DoctorClass;
  /** "YYYY-MM-DD" or null. */
  birthday: string | null;
  anniversary: string | null;
  territory: { id: string; code: string; name: string };
  chambers: Chamber[];
};

/** Choices for filters and the form, limited to the user's territories. */
export type DoctorOptions = {
  territories: { id: string; code: string; name: string }[];
  specialties: string[];
};
