import { headers } from "next/headers";

/**
 * The visitor's address, used for sign-in limits and the audit log. Each proxy appends the address
 * it saw to X-Forwarded-For, so only the entries our own proxies added can be trusted: the first
 * entry is whatever the visitor typed. TRUSTED_PROXY_HOPS = number of our proxies (default 1).
 */
export function clientIpFrom(h: Headers): string {
  const chain = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const hops = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "", 10) || 1);
  return chain[Math.max(0, chain.length - hops)] ?? h.get("x-real-ip") ?? "unknown";
}

/** IP and user agent of the current request (route handlers, server actions, server components). */
export async function getRequestMeta(): Promise<{ ip: string; userAgent: string | null }> {
  const h = await headers();
  return { ip: clientIpFrom(h), userAgent: h.get("user-agent") };
}
