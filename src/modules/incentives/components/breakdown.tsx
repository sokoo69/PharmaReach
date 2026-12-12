"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { Pct } from "@/modules/targets/components/targets-view";
import type { Breakdown as BreakdownData, Line, ProductLine } from "../schema";

export function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

function LineBlock(props: { title: string; line: Line & { products: ProductLine[] } }) {
  const t = useTranslations("incentives");
  const money = useMoney();
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold text-slate-900">{props.title}</h3>
        <Pct pct={props.line.pct} />
      </div>
      <p className="text-sm text-slate-600">
        {t("achievedOf", {
          achieved: money(props.line.achieved),
          target: money(props.line.target),
        })}
      </p>
      {props.line.products.length > 0 && (
        <table className="w-full text-xs">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 text-left font-medium">{t("product")}</th>
              <th className="py-1 text-right font-medium">{t("target")}</th>
              <th className="py-1 text-right font-medium">{t("achieved")}</th>
              <th className="py-1 text-right font-medium">{t("units")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {props.line.products.map((p) => (
              <tr key={p.product.id}>
                <td className="py-1 text-slate-800">{p.product.name}</td>
                <td className="py-1 text-right tabular-nums">{money(p.target)}</td>
                <td className="py-1 text-right tabular-nums">
                  {money(p.achieved)}
                  {p.pct !== null && (
                    <span className="ml-1 text-slate-500">
                      (<Num value={p.pct} />
                      %)
                    </span>
                  )}
                </td>
                <td className="py-1 text-right tabular-nums">
                  <Num value={p.achievedQty} />
                  {p.targetQty !== null && (
                    <>
                      {" "}
                      / <Num value={p.targetQty} />
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Primary and secondary achievement with product lines, and how the incentive was worked out. */
export function Breakdown({ data }: { data: BreakdownData }) {
  const t = useTranslations("incentives");
  const tTypes = useTranslations("targets.types");
  const money = useMoney();
  const inc = data.incentive;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">
        {t("territoryLine", { code: data.territory.code, name: data.territory.name })}
      </p>
      <LineBlock title={tTypes("SECONDARY")} line={data.secondary} />
      <LineBlock title={tTypes("PRIMARY")} line={data.primary} />
      {data.rule && inc ? (
        <section className="flex flex-col gap-1 rounded-lg bg-slate-50 p-3 text-sm">
          <h3 className="font-semibold text-slate-900">{t("howCalculated")}</h3>
          <p className="text-slate-600">
            {t("ruleLine", {
              basis: tTypes(data.rule.basis),
              threshold: Number(data.rule.thresholdPct),
              rate: Number(data.rule.ratePct),
            })}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
            <dt className="text-slate-600">{t("thresholdAmount")}</dt>
            <dd className="text-right tabular-nums">{money(inc.thresholdAmount)}</dd>
            <dt className="text-slate-600">{t("aboveThreshold")}</dt>
            <dd className="text-right tabular-nums">{money(inc.aboveThreshold)}</dd>
            <dt className="border-t border-slate-200 pt-1 font-semibold">{t("incentive")}</dt>
            <dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums">
              {money(inc.amount)}
            </dd>
          </dl>
          {!inc.eligible && <p className="text-xs text-amber-700">{t("notEligible")}</p>}
        </section>
      ) : (
        <p className="text-sm text-slate-500">{t("noRule")}</p>
      )}
    </div>
  );
}
