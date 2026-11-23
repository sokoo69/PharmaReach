/**
 * Valid doctor visits by one MPO in [range.from, range.to) (Dhaka days), per doctor id.
 *
 * DCR is not built yet (docs/PROGRESS.md), so no visits exist and every count is 0: the visit plan
 * shows every doctor as still to visit. The DCR task replaces this body with a count of valid DCR
 * rows (doctorId in doctorIds, mpoId, checkInAt inside the range), keeping this signature.
 */
export async function countDoctorVisits(
  mpoId: string,
  doctorIds: readonly string[],
  range: { from: string; to: string },
): Promise<Map<string, number>> {
  void [mpoId, doctorIds, range];
  return new Map();
}
