import { ok, requireSuperAdmin } from "@/lib/api";
import { systemHealth } from "@/modules/platform/health";

export const GET = requireSuperAdmin(async () => ok(await systemHealth()));
