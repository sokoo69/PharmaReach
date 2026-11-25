import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/** Route protection: verifies the session JWT only (see authorized() in auth.config.ts). */
export default NextAuth(authConfig).auth;

export const config = {
  matcher: [
    // PWA files (service worker, manifest, offline page) must load without a session.
    "/((?!api/auth|_next/static|_next/image|favicon.ico|serwist/|manifest.webmanifest|offline$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
