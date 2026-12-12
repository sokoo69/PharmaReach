import type { SessionUser } from "@/lib/api";
import type { RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS, type Permission } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { Prisma } from "@/generated/prisma/client";
import { saveReport, savePhoto } from "@/modules/dcr/report";
import { checkIn, checkOut, visitIdByClientUuid } from "@/modules/dcr/service";
import { createOrder } from "@/modules/orders/service";
import { checkClientTime } from "./clock";
import { syncOpSchema, type SyncOp, type SyncOpResult } from "./schema";

/** A PROCESSING claim older than this is treated as abandoned (the server died mid-op). */
const STALE_MS = 2 * 60 * 1000;

const PERMISSION: Record<SyncOp["type"], Permission> = {
  "dcr.check_in": PERMS.dcr.create,
  "dcr.report": PERMS.dcr.create,
  "dcr.photo": PERMS.dcr.create,
  "dcr.check_out": PERMS.dcr.create,
  "order.create": PERMS.order.create,
};

type Claim = { kind: "claimed" } | { kind: "done"; result: SyncOpResult };

/**
 * Exactly-once per opId: the first request inserts a PROCESSING row (unique on tenant + opId);
 * replays get the stored outcome. A stale claim may be taken over; a fresh one means "retry".
 */
async function claim(user: SessionUser, op: SyncOp): Promise<Claim> {
  try {
    await db.syncOp.create({
      data: { userId: user.id, opId: op.opId, type: op.type, status: "PROCESSING" },
    });
    return { kind: "claimed" };
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
  }
  const existing = await db.syncOp.findFirst({ where: { opId: op.opId } });
  if (!existing || existing.userId !== user.id) {
    return {
      kind: "done",
      result: {
        opId: op.opId,
        status: "conflict",
        code: "op_id_taken",
        message: "Duplicate operation id",
      },
    };
  }
  if (existing.status === "APPLIED") {
    return {
      kind: "done",
      result: {
        opId: op.opId,
        status: "duplicate",
        result: (existing.result ?? {}) as Record<string, unknown>,
      },
    };
  }
  if (existing.status === "REJECTED") {
    const r = (existing.result ?? {}) as { code?: string; message?: string };
    return {
      kind: "done",
      result: {
        opId: op.opId,
        status: "conflict",
        code: r.code ?? "rejected",
        message: r.message ?? "",
      },
    };
  }
  if (Date.now() - existing.updatedAt.getTime() < STALE_MS) {
    return { kind: "done", result: { opId: op.opId, status: "retry", code: "in_progress" } };
  }
  const taken = await db.syncOp.updateMany({
    where: { id: existing.id, status: "PROCESSING", updatedAt: existing.updatedAt },
    data: { status: "PROCESSING" },
  });
  return taken.count
    ? { kind: "claimed" }
    : { kind: "done", result: { opId: op.opId, status: "retry", code: "in_progress" } };
}

async function run(
  user: SessionUser,
  op: SyncOp,
  at: Date,
  files: ReadonlyMap<string, Uint8Array>,
  meta: RequestMeta,
): Promise<Record<string, unknown>> {
  switch (op.type) {
    case "dcr.check_in": {
      const v = await checkIn(user, op.payload, meta, at);
      return { visitId: v.id, valid: v.valid, distanceM: v.distanceM };
    }
    case "dcr.report": {
      const { visit, ...report } = op.payload;
      return saveReport(user, await visitIdByClientUuid(user, visit), report, meta, at);
    }
    case "dcr.photo": {
      const bytes = files.get(op.opId);
      if (!bytes)
        throw new AppError("VALIDATION", "The photo file is missing", { reason: "photo_missing" });
      const { visit, fileAt } = op.payload;
      return savePhoto(user, await visitIdByClientUuid(user, visit), bytes, meta, at, fileAt);
    }
    case "dcr.check_out": {
      const { visit, ...fix } = op.payload;
      const v = await checkOut(user, await visitIdByClientUuid(user, visit), fix, meta, at);
      return { visitId: v.id };
    }
    case "order.create": {
      const o = await createOrder(user, op.payload, meta, at);
      return { orderId: o.id, orderNo: o.orderNo, status: o.status };
    }
  }
}

/** Rule failures (4xx) are permanent: the device shows them as conflicts. Anything else: retry. */
function asConflict(err: unknown): { code: string; message: string } | null {
  if (!(err instanceof AppError) || err.code === "INTERNAL" || err.code === "RATE_LIMITED")
    return null;
  const reason = (err.details as { reason?: string } | undefined)?.reason;
  return { code: reason ?? err.code.toLowerCase(), message: err.message };
}

async function processOne(
  user: SessionUser,
  op: SyncOp,
  files: ReadonlyMap<string, Uint8Array>,
  meta: RequestMeta,
): Promise<SyncOpResult> {
  const c = await claim(user, op);
  if (c.kind === "done") return c.result;

  const reject = async (code: string, message: string): Promise<SyncOpResult> => {
    await db.syncOp.updateMany({
      where: { opId: op.opId },
      data: { status: "REJECTED", result: { code, message } },
    });
    return { opId: op.opId, status: "conflict", code, message };
  };

  if (!can(user, PERMISSION[op.type])) return reject("forbidden", "You may not record this");
  const clock = checkClientTime(op.at);
  if (!clock.ok) return reject(clock.code, "The phone's date and time look wrong");

  try {
    const result = await run(user, op, clock.at, files, meta);
    await db.syncOp.updateMany({
      where: { opId: op.opId },
      data: { status: "APPLIED", result: result as Prisma.InputJsonObject },
    });
    return { opId: op.opId, status: "applied", result };
  } catch (err) {
    const conflict = asConflict(err);
    if (conflict) return reject(conflict.code, conflict.message);
    console.error("[sync] op failed", op.type, op.opId, err);
    // Release the claim so the device's retry runs it again.
    await db.syncOp
      .deleteMany({ where: { opId: op.opId, status: "PROCESSING" } })
      .catch(() => undefined);
    return { opId: op.opId, status: "retry", code: "server_error" };
  }
}

/**
 * Applies queued writes in the order the device recorded them. Each op is idempotent on its opId.
 * After a "retry", later ops wait (they may depend on it): they come back as retry too.
 */
export async function processBatch(
  user: SessionUser,
  rawOps: readonly unknown[],
  files: ReadonlyMap<string, Uint8Array>,
  meta: RequestMeta,
): Promise<SyncOpResult[]> {
  const results: SyncOpResult[] = [];
  let blocked = false;
  for (const raw of rawOps) {
    const opId = (raw as { opId?: unknown })?.opId;
    const id = typeof opId === "string" ? opId : "";
    if (blocked) {
      results.push({ opId: id, status: "retry", code: "waiting" });
      continue;
    }
    const parsed = syncOpSchema.safeParse(raw);
    if (!parsed.success) {
      results.push({
        opId: id,
        status: "conflict",
        code: "invalid_op",
        message: "This change is not valid",
      });
      continue;
    }
    const r = await processOne(user, parsed.data, files, meta);
    results.push(r);
    if (r.status === "retry") blocked = true;
  }
  return results;
}
