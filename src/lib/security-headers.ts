/** Response headers for every page and API route (next.config.ts). */

/** Map tiles (src/components/map, team map). */
const TILES = "https://tile.openstreetmap.org";
/** A form post to our server may redirect there (Google sign-in without JavaScript). */
const GOOGLE = "https://accounts.google.com";

/**
 * Scripts and styles come only from this site. 'unsafe-inline' stays because pages are partly
 * prerendered (cacheComponents), so Next's own inline scripts cannot carry a per-request nonce.
 * 'unsafe-eval' and the websocket are for the dev server only.
 */
export function contentSecurityPolicy(dev: boolean): string {
  const rules: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", TILES],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(dev ? ["ws:"] : [])],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", GOOGLE],
  };
  return Object.entries(rules)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(dev: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(dev) },
    // Browsers ignore it over plain http, so local development is not affected.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The app needs the position (check-in) and the camera (photo proof), nothing else.
    {
      key: "Permissions-Policy",
      value: "geolocation=(self), camera=(self), microphone=(), payment=(), usb=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  ];
}
