"use client";

import { ChevronRight, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Num } from "@/components/ui/num";
import { cn } from "@/lib/cn";
import { toCsv } from "@/lib/csv";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListOrgNodesQuery } from "../api";
import { childTypeOf, type OrgNodeDto } from "../schema";
import { DeleteOrgNodeModal, OrgNodeFormModal, type NodeFormTarget } from "./org-node-modals";

type Tree = {
  roots: OrgNodeDto[];
  children: Map<string, OrgNodeDto[]>;
  byId: Map<string, OrgNodeDto>;
};

function buildTree(nodes: readonly OrgNodeDto[]): Tree {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, OrgNodeDto[]>();
  const roots: OrgNodeDto[] = [];
  for (const n of nodes) {
    if (!n.parentId) roots.push(n);
    else children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  }
  return { roots, children, byId };
}

/** Ids of matching nodes plus their ancestors, or null when there is no search. */
function visibleIds(tree: Tree, nodes: readonly OrgNodeDto[], query: string): Set<string> | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const ids = new Set<string>();
  for (const n of nodes) {
    if (!n.code.toLowerCase().includes(q) && !n.name.toLowerCase().includes(q)) continue;
    for (let cur: OrgNodeDto | undefined = n; cur && !ids.has(cur.id);) {
      ids.add(cur.id);
      cur = cur.parentId ? tree.byId.get(cur.parentId) : undefined;
    }
  }
  return ids;
}

export function OrgTreeView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("orgPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data: nodes = [], isLoading, error } = useListOrgNodesQuery();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<NodeFormTarget | null>(null);
  const [deleting, setDeleting] = useState<OrgNodeDto | null>(null);

  const tree = useMemo(() => buildTree(nodes), [nodes]);
  const visible = useMemo(() => visibleIds(tree, nodes, query), [tree, nodes, query]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const exportCsv = () => {
    const header = [t("type"), t("code"), t("name"), t("parentCode")];
    const rows = nodes.map((n) => [
      t(`types.${n.type}`),
      n.code,
      n.name,
      n.parentId ? (tree.byId.get(n.parentId)?.code ?? "") : "",
    ]);
    const csv = toCsv([header, ...rows]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "org-units.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderNodes = (list: readonly OrgNodeDto[], depth: number) => (
    <ul className="flex flex-col">
      {list
        .filter((n) => !visible || visible.has(n.id))
        .map((n) => {
          const kids = tree.children.get(n.id) ?? [];
          const isOpen = visible ? true : expanded.has(n.id);
          const childType = childTypeOf(n.type);
          return (
            <li key={n.id}>
              <div
                className="group flex min-h-11 items-center gap-2 border-b border-slate-100 pr-2 hover:bg-slate-50"
                style={{ paddingLeft: `${depth * 1.5 + 0.5}rem` }}
              >
                <button
                  type="button"
                  onClick={() => toggle(n.id)}
                  disabled={!kids.length || Boolean(visible)}
                  aria-expanded={kids.length ? isOpen : undefined}
                  aria-label={t(isOpen ? "collapse" : "expand", { name: n.name })}
                  className="grid size-7 place-items-center rounded text-slate-500 hover:bg-slate-200 disabled:invisible"
                >
                  <ChevronRight
                    className={cn("size-4 transition-transform", isOpen && "rotate-90")}
                    aria-hidden
                  />
                </button>
                <Badge tone={n.type === "MARKET" ? "neutral" : "brand"}>
                  {t(`types.${n.type}`)}
                </Badge>
                <span className="font-mono text-sm text-slate-600">{n.code}</span>
                <span className="truncate text-sm font-medium text-slate-900">{n.name}</span>
                {kids.length > 0 && (
                  <span className="text-xs text-slate-500">
                    (<Num value={kids.length} />)
                  </span>
                )}
                {canManage && (
                  <span className="ml-auto flex shrink-0 gap-1">
                    {childType && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setForm({ mode: "create", type: childType, parent: n })}
                      >
                        <Plus className="size-4" aria-hidden />
                        <span className="hidden sm:inline">{t(`types.${childType}`)}</span>
                        <span className="sr-only sm:hidden">
                          {t("addChild", { type: t(`types.${childType}`) })}
                        </span>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setForm({ mode: "edit", node: n })}
                      aria-label={`${tCommon("edit")} ${n.name}`}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleting(n)}
                      aria-label={`${tCommon("delete")} ${n.name}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </span>
                )}
              </div>
              {isOpen && kids.length > 0 && renderNodes(kids, depth + 1)}
            </li>
          );
        })}
    </ul>
  );

  const shownCount = visible ? visible.size : tree.roots.length;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv} disabled={!nodes.length}>
              <Download className="size-4" aria-hidden />
              {t("export")}
            </Button>
            {canManage && (
              <Button onClick={() => setForm({ mode: "create", type: "ZONE", parent: null })}>
                <Plus className="size-4" aria-hidden />
                {t("addChild", { type: t("types.ZONE") })}
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-72">
          <Input
            type="search"
            label={tCommon("search")}
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button variant="ghost" onClick={() => setExpanded(new Set(tree.children.keys()))}>
          {t("expandAll")}
        </Button>
        <Button variant="ghost" onClick={() => setExpanded(new Set())}>
          {t("collapseAll")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <section
          aria-label={t("title")}
          aria-busy={isLoading || undefined}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white"
        >
          {isLoading ? (
            <p className="px-4 py-6 text-sm text-slate-500">{tCommon("loading")}</p>
          ) : shownCount === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">
              {query ? tCommon("noData") : t("empty")}
            </p>
          ) : (
            renderNodes(tree.roots, 0)
          )}
        </section>
      )}
      {form && <OrgNodeFormModal target={form} onClose={() => setForm(null)} />}
      {deleting && <DeleteOrgNodeModal node={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
