import { headers } from "next/headers";

/** X-Forwarded-For is only trustworthy behind a reverse proxy that sets it. */
export function clientIpFrom(h: Headers): string {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "unknown";
}

/** IP and user agent of the current request (route handlers, server actions, server components). */
export async function getRequestMeta(): Promise<{ ip: string; userAgent: string | null }> {
  const h = await headers();
  return { ip: clientIpFrom(h), userAgent: h.get("user-agent") };
}
