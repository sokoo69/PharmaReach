import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { ZodError } from "zod";
import { deviceStatus } from "@/modules/devices/login";
import { isDeviceBound } from "@/modules/devices/rules";
import { assertPlanAllows } from "@/modules/billing/access";
import { auth } from "./auth";
import { isReadRequest } from "@/modules/impersonation/claims";
import { recordError } from "./error-log";
import { AppError } from "./errors";
import type { Permission } from "./permissions";
import { canAll } from "./rbac";
import { getRequestMeta } from "./request-meta";
import { runWithTenant } from "./tenant-context";

export type ApiMeta = {
  page?: number;
  pageSize?: number;
  total?: number;
  /** Inventory lists: total units of the filtered lines. */
  units?: number;
  /** Dues list: sum of dues over the filter (Decimal string). */
  totalDue?: string;
  /** Primary sales list: sum of values over the filter (Decimal string). */
  totalValue?: string;
};
export type SessionUser = Session["user"] & { tenantId: string };

/** Success envelope: { data, error: null, meta }. */
export function ok<T>(data: T, meta?: ApiMeta, init?: ResponseInit): Response {
  return Response.json({ data, error: null, meta }, init);
}

function fail(error: AppError): Response {
  const body = { code: error.code, message: error.message, details: error.details };
  return Response.json({ data: null, error: body }, { status: error.status });
}

function toAppError(err: unknown, req: NextRequest): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return new AppError("VALIDATION", "Invalid input", err.issues);
  console.error("[api] unhandled error", err);
  recordError("api", `${req.method} ${req.nextUrl.pathname}`, err);
  return new AppError("INTERNAL", "Something went wrong");
}

export type AuthedContext<P> = {
  params: P;
  user: SessionUser;
  meta: { ip: string; userAgent: string | null };
};

type RouteContext<P> = { params: Promise<P> };

/**
 * Route handler wrapper: auth > permission > tenant context. The handler then validates, calls
 * the service, audits and responds. tenantId comes from the session only.
 *
 *   export const GET = requirePermission(PERMS.role.read, async (req, { user }) => ok(...));
 */
export function requirePermission<P = Record<string, never>>(
  permission: Permission | readonly Permission[],
  handler: (req: NextRequest, ctx: AuthedContext<P>) => Promise<Response>,
) {
  const required = typeof permission === "string" ? [permission] : permission;
  return async (req: NextRequest, ctx: RouteContext<P>): Promise<Response> => {
    try {
      const session = await auth();
      if (!session?.user?.id) throw new AppError("UNAUTHENTICATED", "Sign in required");
      const { tenantId } = session.user;
      // Tenant routes need a tenant; platform super admins use the (super) routes.
      if (!tenantId || !canAll(session.user, required)) {
        throw new AppError("FORBIDDEN", "You do not have permission to do this");
      }
      if (session.user.impersonation && !isReadRequest(req.method)) {
        throw new AppError("READ_ONLY", "Read-only view of a company");
      }
      // Field users: every request checks the device, so a remote lock takes effect at once.
      if (isDeviceBound(session.user)) {
        const status = await deviceStatus(session.user.id, session.user.deviceKey);
        if (status !== "ACTIVE") {
          const reason = !session.user.deviceKey
            ? "device_missing" // signed in before the device rule: sign in again to register
            : status === "LOCKED"
              ? "device_locked"
              : "device_pending";
          throw new AppError("UNAUTHENTICATED", "This device may not be used", { reason });
        }
      }
      const [params, meta] = await Promise.all([ctx.params, getRequestMeta()]);
      const user: SessionUser = { ...session.user, tenantId };
      return await runWithTenant(tenantId, async () => {
        await assertPlanAllows(required);
        return handler(req, { params, user, meta });
      });
    } catch (err) {
      // Let Next.js handle its own control-flow errors (prerender bail-out, redirect, notFound).
      unstable_rethrow(err);
      return fail(toAppError(err, req));
    }
  };
}

export type SuperContext<P> = {
  params: P;
  user: Session["user"];
  meta: { ip: string; userAgent: string | null };
};

/**
 * Route handler wrapper for platform routes (/api/v1/super/*): platform super admins only.
 * No tenant context is set; handlers use the unscoped client deliberately.
 */
export function requireSuperAdmin<P = Record<string, never>>(
  handler: (req: NextRequest, ctx: SuperContext<P>) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: RouteContext<P>): Promise<Response> => {
    try {
      const session = await auth();
      if (!session?.user?.id) throw new AppError("UNAUTHENTICATED", "Sign in required");
      if (!session.user.isSuperAdmin) throw new AppError("FORBIDDEN", "Platform admins only");
      const [params, meta] = await Promise.all([ctx.params, getRequestMeta()]);
      return await handler(req, { params, user: session.user, meta });
    } catch (err) {
      unstable_rethrow(err);
      return fail(toAppError(err, req));
    }
  };
}

/** Parse a JSON body; malformed JSON becomes a VALIDATION error. */
export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError("VALIDATION", "Body must be valid JSON");
  }
}
