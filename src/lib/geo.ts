import { z } from "zod";

export type LatLng = { lat: number; lng: number };

/** Pins must fall inside Bangladesh (with a small margin), which catches swapped lat/lng. */
export const BD_BOUNDS = { minLat: 20.5, maxLat: 26.7, minLng: 88.0, maxLng: 92.7 } as const;

export const inBangladesh = (p: LatLng): boolean =>
  p.lat >= BD_BOUNDS.minLat &&
  p.lat <= BD_BOUNDS.maxLat &&
  p.lng >= BD_BOUNDS.minLng &&
  p.lng <= BD_BOUNDS.maxLng;

export const latSchema = z.number().min(BD_BOUNDS.minLat).max(BD_BOUNDS.maxLat);
export const lngSchema = z.number().min(BD_BOUNDS.minLng).max(BD_BOUNDS.maxLng);
