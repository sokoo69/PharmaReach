import type { NextAuthConfig } from "next-auth";
import { PENDING_2FA_COOKIE } from "@/modules/auth/constants";
import { endIfExpired } from "@/modules/impersonation/claims";

/** Paths reachable without a session. */
const PUBLIC_PATHS = ["/login"];

/**
 * Edge-safe Auth.js config: no Prisma, no Redis. Used by src/proxy.ts to verify the JWT only.
 * Providers and DB callbacks live in src/lib/auth.ts.
 */
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  // Host header is trusted; run behind a reverse proxy you control (or set AUTH_URL).
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname, search } = request.nextUrl;
      const loggedIn = Boolean(auth?.user);
      const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

      // The second-factor step only makes sense with a pending login.
      if (pathname === "/login/2fa" && !request.cookies.has(PENDING_2FA_COOKIE)) {
        return Response.redirect(new URL("/login?code=2fa_expired", request.nextUrl));
      }
      const superAdmin = Boolean(auth?.user?.isSuperAdmin);
      const home = superAdmin ? "/super/tenants" : "/dashboard";
      if (isPublic) {
        return loggedIn ? Response.redirect(new URL(home, request.nextUrl)) : true;
      }
      if (loggedIn) {
        const isApi = pathname.startsWith("/api/");
        const isSuperArea = pathname.startsWith("/super") || pathname.startsWith("/api/v1/super");
        // Platform panel: platform super admins only.
        if (isSuperArea && !superAdmin) {
          return isApi
            ? Response.json(
                { data: null, error: { code: "FORBIDDEN", message: "Platform admins only" } },
                { status: 403, headers: { "Cache-Control": "no-store" } },
              )
            : Response.redirect(new URL("/dashboard", request.nextUrl));
        }
        // Platform super admins have no tenant: keep them out of tenant pages (own settings allowed).
        if (superAdmin && !isSuperArea && !isApi && !pathname.startsWith("/settings")) {
          return Response.redirect(new URL(home, request.nextUrl));
        }
        return true;
      }

      if (pathname.startsWith("/api/")) {
        return Response.json(
          { data: null, error: { code: "UNAUTHENTICATED", message: "Sign in required" } },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        );
      }
      const login = new URL("/login", request.nextUrl);
      login.searchParams.set("callbackUrl", pathname + search);
      return Response.redirect(login);
    },
    jwt: ({ token }) => endIfExpired(token, Date.now()),
    // Copy token claims into the session (no DB access here).
    session({ session, token }) {
      session.user.id = token.userId;
      session.user.tenantId = token.tenantId;
      session.user.roleIds = token.roleIds;
      session.user.permissions = token.permissions;
      session.user.isSuperAdmin = token.isSuperAdmin;
      session.user.deviceKey = token.deviceKey ?? null;
      session.user.impersonation = token.impersonation ?? null;
      return session;
    },
  },
} satisfies NextAuthConfig;
