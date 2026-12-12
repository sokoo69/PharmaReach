export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "READ_ONLY"
  | "PLAN_FEATURE"
  | "PLAN_USERS"
  | "PLAN_MPOS"
  | "INTERNAL";

const STATUS: Record<AppErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  // A platform admin looking at a company (src/modules/impersonation).
  READ_ONLY: 403,
  // The company's subscription does not allow it.
  PLAN_FEATURE: 403,
  PLAN_USERS: 403,
  PLAN_MPOS: 403,
  INTERNAL: 500,
};

/** Throw from services; route handlers map it to an HTTP status and the error envelope. */
export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
  }
}
