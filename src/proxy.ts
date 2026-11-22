import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/** Route protection: verifies the session JWT only (see authorized() in auth.config.ts). */
export default NextAuth(authConfig).auth;

export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
