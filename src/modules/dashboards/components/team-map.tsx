"use client";

// Leaflet touches `window`: load only through next/dynamic with ssr: false (see live-dashboard.tsx).
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { CheckInPoint } from "../schema";

const DHAKA: [number, number] = [23.8103, 90.4125];
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
// Required by the OpenStreetMap tile licence; not translatable UI text.
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
/** Distinct, colour-blind-friendly hues; one per MPO (cycled). */
const PALETTE = [
  "#0f766e",
  "#2563eb",
  "#c2410c",
  "#7c3aed",
  "#be185d",
  "#4d7c0f",
  "#0369a1",
  "#a16207",
];

function FitBounds({ points }: { points: CheckInPoint[] }) {
  const map = useMap();
  const key = points.map((p) => p.dcrId).join(",");
  useEffect(() => {
    if (!points.length) return;
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    // Refit only when the set of points changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export type MapLabels = {
  title: string;
  invalid: string;
  open: string;
  planned: string;
  unplanned: string;
  time: (iso: string) => string;
};

export default function TeamMap({
  points,
  labels,
  selected,
}: {
  points: CheckInPoint[];
  labels: MapLabels;
  /** Highlight one MPO (others fade). */
  selected: string | null;
}) {
  const colour = new Map<string, string>();
  for (const p of points)
    if (!colour.has(p.mpo.id)) colour.set(p.mpo.id, PALETTE[colour.size % PALETTE.length]!);
  return (
    <MapContainer
      center={DHAKA}
      zoom={11}
      scrollWheelZoom={false}
      className="h-[420px] w-full rounded-lg"
      aria-label={labels.title}
    >
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
      <FitBounds points={points} />
      {points.map((p) => {
        const dim = selected !== null && selected !== p.mpo.id;
        return (
          <CircleMarker
            key={p.dcrId}
            center={[p.lat, p.lng]}
            radius={p.checkOutAt ? 7 : 10}
            pathOptions={{
              color: p.valid ? "#ffffff" : "#dc2626",
              weight: p.valid ? 2 : 3,
              fillColor: colour.get(p.mpo.id),
              fillOpacity: dim ? 0.15 : 0.9,
              opacity: dim ? 0.3 : 1,
            }}
          >
            <Tooltip>{p.mpo.name}</Tooltip>
            <Popup>
              <strong>{p.mpo.name}</strong>
              <br />
              {p.place} · {labels.time(p.at)}
              <br />
              {p.planned ? labels.planned : labels.unplanned}
              {!p.valid && ` · ${labels.invalid}`}
              {!p.checkOutAt && ` · ${labels.open}`}
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
