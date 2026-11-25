import { dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";

/**
 * Valid doctor visits (DCR check-ins inside the GPS radius) by one MPO in [range.from, range.to)
 * (Dhaka days), per doctor id. Empty until the DCR feature starts writing Dcr rows.
 */
export async function countDoctorVisits(
  mpoId: string,
  doctorIds: readonly string[],
  range: { from: string; to: string },
): Promise<Map<string, number>> {
  if (!doctorIds.length) return new Map();
  const rows = await db.dcr.groupBy({
    by: ["doctorId"],
    where: {
      mpoId,
      valid: true,
      doctorId: { in: [...doctorIds] },
      checkInAt: { gte: dhakaDayStart(range.from), lt: dhakaDayStart(range.to) },
    },
    _count: { _all: true },
  });
  return new Map(rows.flatMap((r) => (r.doctorId ? [[r.doctorId, r._count._all] as const] : [])));
}
