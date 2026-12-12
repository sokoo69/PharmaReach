"use server";

import { audit } from "@/lib/audit";
import { requireOwnSession } from "@/lib/auth";
import { getRequestMeta } from "@/lib/request-meta";
import { secondFactorCodeSchema } from "./schema";
import {
  confirmSetup,
  disable,
  regenerateBackupCodes,
  startSetup,
  type ManageResult,
} from "./service/two-factor";

/** Self-service: any signed-in user manages their own 2FA, so no permission beyond the session. */
async function auditSelf(action: string, after?: Record<string, unknown>) {
  const session = await requireOwnSession();
  await audit(session.user, await getRequestMeta(), {
    entity: "User",
    entityId: session.user.id,
    action,
    after,
  });
}

export async function startTwoFactorSetupAction(): Promise<
  ManageResult<{ qrDataUrl: string; secret: string }>
> {
  const session = await requireOwnSession();
  const result = await startSetup(session.user.id);
  // The secret itself is never logged (redacted); only that setup started.
  if (result.ok) await auditSelf("user.2fa.setup_start");
  return result;
}

export async function confirmTwoFactorSetupAction(code: unknown): Promise<ManageResult<string[]>> {
  const session = await requireOwnSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await confirmSetup(session.user.id, parsed.data);
  if (result.ok) await auditSelf("user.2fa.enable", { backupCodes: result.value.length });
  return result;
}

export async function disableTwoFactorAction(code: unknown): Promise<ManageResult<null>> {
  const session = await requireOwnSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await disable(session.user.id, parsed.data);
  if (result.ok) await auditSelf("user.2fa.disable");
  return result;
}

export async function regenerateBackupCodesAction(code: unknown): Promise<ManageResult<string[]>> {
  const session = await requireOwnSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await regenerateBackupCodes(session.user.id, parsed.data);
  if (result.ok)
    await auditSelf("user.2fa.backup_codes.regenerate", { backupCodes: result.value.length });
  return result;
}
