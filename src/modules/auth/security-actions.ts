"use server";

import { recordAudit } from "@/lib/audit";
import { requireSession } from "@/lib/auth";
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
async function audit(action: string, after?: { backupCodes: number }) {
  const session = await requireSession();
  const { ip, userAgent } = await getRequestMeta();
  await recordAudit({
    tenantId: session.user.tenantId,
    actorId: session.user.id,
    entity: "User",
    entityId: session.user.id,
    action,
    after,
    ip,
    userAgent,
  });
}

export async function startTwoFactorSetupAction(): Promise<
  ManageResult<{ qrDataUrl: string; secret: string }>
> {
  const session = await requireSession();
  return startSetup(session.user.id);
}

export async function confirmTwoFactorSetupAction(code: unknown): Promise<ManageResult<string[]>> {
  const session = await requireSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await confirmSetup(session.user.id, parsed.data);
  if (result.ok) await audit("user.2fa.enable", { backupCodes: result.value.length });
  return result;
}

export async function disableTwoFactorAction(code: unknown): Promise<ManageResult<null>> {
  const session = await requireSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await disable(session.user.id, parsed.data);
  if (result.ok) await audit("user.2fa.disable");
  return result;
}

export async function regenerateBackupCodesAction(code: unknown): Promise<ManageResult<string[]>> {
  const session = await requireSession();
  const parsed = secondFactorCodeSchema.safeParse(code);
  if (!parsed.success) return { ok: false, error: "invalid_code" };
  const result = await regenerateBackupCodes(session.user.id, parsed.data);
  if (result.ok)
    await audit("user.2fa.backup_codes.regenerate", { backupCodes: result.value.length });
  return result;
}
