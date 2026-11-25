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

/** Mean Earth radius (IUGG), metres. */
const EARTH_RADIUS_M = 6_371_008.8;
const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Great-circle distance in metres between two WGS84 points (haversine). Accurate to well under a
 * metre at check-in distances; the spherical model's error (≤0.5%) is far below GPS noise.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  // min() guards against h creeping past 1 from floating-point error for antipodal points.
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
