"use server";

import { z } from "zod";
import { auth, unstable_update } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getRequestMeta } from "@/lib/request-meta";
import { impersonationReason } from "./schema";
import { endImpersonation, startImpersonation } from "./service";

const startSchema = z.object({ tenantId: z.string().min(1).max(40), reason: impersonationReason });

/**
 * Look at a company's screens, read-only. The JWT callback (src/lib/auth.ts) re-reads the stored
 * session, so the cookie can only ever point at a recorded one. The client then reloads the page.
 */
export async function startImpersonationAction(input: unknown): Promise<{ ok: boolean }> {
  const session = await auth();
  if (!session?.user?.isSuperAdmin) return { ok: false };
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    const id = await startImpersonation(session.user.id, parsed.data, await getRequestMeta());
    await unstable_update({ impersonationId: id });
    return { ok: true };
  } catch (err) {
    if (err instanceof AppError) return { ok: false };
    throw err;
  }
}

export async function endImpersonationAction(): Promise<void> {
  const session = await auth();
  const current = session?.user?.impersonation;
  if (session?.user && current) {
    await endImpersonation(current.id, session.user.id, await getRequestMeta());
  }
  await unstable_update({ impersonationId: null });
}
