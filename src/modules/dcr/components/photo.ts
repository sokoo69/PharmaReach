"use client";

const MAX_SIDE = 1280;
const QUALITY = 0.75;

/** "2026-11-25 13:45 +06" in Dhaka time (digits only, so it renders on any canvas font). */
export function dhakaStamp(at: Date): string {
  const s = at.toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).slice(0, 16);
  return `${s} +06`;
}

/**
 * Photo proof for upload: scaled to at most 1280 px (mobile data in the field), JPEG, with the
 * Dhaka date/time and the visit name burned into a strip at the bottom. The server also records
 * when it received the file.
 */
export async function stampAndCompress(file: Blob, label: string, at = new Date()): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const size = Math.max(14, Math.round(w / 40));
  const strip = Math.round(size * 2.6);
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, h - strip, w, strip);
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText(`${dhakaStamp(at)}  ·  ${label}`.slice(0, 90), size, h - strip / 2);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Encode failed"))),
      "image/jpeg",
      QUALITY,
    ),
  );
}
