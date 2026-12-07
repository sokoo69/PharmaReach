import { getTranslations } from "next-intl/server";
import { ok, requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { summaryQuerySchema } from "@/modules/expenses/schema";
import { expenseSummary } from "@/modules/expenses/service";

const HEADERS = [
  "mpo",
  "territory",
  "days",
  "km",
  "da",
  "ta",
  "total",
  "pending",
  "payable",
  "reimbursed",
  "rejected",
] as const;

/** Monthly totals per MPO. ?format=csv downloads it (report:export). */
export const GET = requirePermission(PERMS.expense.read, async (req, { user }) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const { month } = summaryQuerySchema.parse(params);
  const others = can(user, PERMS.expense.approve) || can(user, PERMS.expense.reimburse);
  const data = await expenseSummary(user, month, others);
  if (params.format !== "csv") return ok(data);
  if (!can(user, PERMS.report.export)) throw new AppError("FORBIDDEN", "Export not allowed");
  const t = await getTranslations("expenses.summary");
  const csv = toCsv([
    HEADERS.map((k) => t(k)),
    ...data.rows.map((r) => [
      r.mpo.name,
      r.territory ?? "",
      String(r.days),
      r.km,
      r.da,
      r.ta,
      r.total,
      r.pending,
      r.payable,
      r.reimbursed,
      String(r.counts.REJECTED),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
