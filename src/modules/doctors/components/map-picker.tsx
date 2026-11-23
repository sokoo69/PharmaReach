"use client";

// Leaflet touches `window`, so this file is only ever loaded through next/dynamic with ssr: false
// (see ./chamber-editor.tsx).
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";

export type LatLng = { lat: number; lng: number };

/** Dhaka; the map opens here when a chamber has no pin yet. */
const DEFAULT_CENTER: LatLng = { lat: 23.8103, lng: 90.4125 };
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
// Required by the OpenStreetMap tile licence; not translatable UI text.
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** An inline SVG pin avoids Leaflet's default marker images, which bundlers break. */
const pinIcon = L.divIcon({
  className: "",
  html: `<svg width="30" height="40" viewBox="0 0 30 40" aria-hidden="true"><path d="M15 0C6.7 0 0 6.6 0 14.8 0 25.9 15 40 15 40s15-14.1 15-25.2C30 6.6 23.3 0 15 0z" fill="#0f766e"/><circle cx="15" cy="15" r="6" fill="#fff"/></svg>`,
  iconSize: [30, 40],
  iconAnchor: [15, 40],
});

function ClickToPlace({ onChange }: { onChange: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Keeps the view on the pin when it moves from outside (e.g. "use my location"). */
function FollowPin({ value }: { value: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 16));
  }, [map, value]);
  return null;
}

export default function MapPicker({
  value,
  onChange,
  readOnly = false,
  label,
}: {
  value: LatLng | null;
  onChange: (p: LatLng) => void;
  readOnly?: boolean;
  label: string;
}) {
  const center = value ?? DEFAULT_CENTER;
  const handlers = useMemo(
    () => ({
      dragend: (e: L.DragEndEvent) => {
        const p = (e.target as L.Marker).getLatLng();
        onChange({ lat: p.lat, lng: p.lng });
      },
    }),
    [onChange],
  );

  return (
    <div
      role="group"
      aria-label={label}
      className="h-64 overflow-hidden rounded-md border border-slate-300"
    >
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={value ? 16 : 11}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
        {!readOnly && <ClickToPlace onChange={onChange} />}
        <FollowPin value={value} />
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={pinIcon}
            draggable={!readOnly}
            eventHandlers={handlers}
            keyboard={false}
          />
        )}
      </MapContainer>
    </div>
  );
}
