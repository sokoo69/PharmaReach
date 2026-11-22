"use client";

import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { PERMISSION_MODULES, type PermissionModule } from "@/lib/permissions";

type Props = {
  value: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  /** Permissions the current user may grant or revoke (their own). */
  grantable: ReadonlySet<string>;
  readOnly?: boolean;
};

const MODULES = Object.keys(PERMISSION_MODULES) as PermissionModule[];

/** Permission grid grouped by module, with a select-all checkbox per module. */
export function PermissionPicker({ value, onChange, grantable, readOnly = false }: Props) {
  const t = useTranslations("permissions");
  const tPage = useTranslations("rolesPage");

  const toggle = (perms: string[], on: boolean) => {
    const next = new Set(value);
    for (const p of perms) {
      if (!grantable.has(p)) continue;
      if (on) next.add(p);
      else next.delete(p);
    }
    onChange(next);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {MODULES.map((module) => {
        const perms = PERMISSION_MODULES[module].map((action) => `${module}:${action}`);
        const selected = perms.filter((p) => value.has(p)).length;
        const editable = !readOnly && perms.some((p) => grantable.has(p));
        const moduleLabel = t(`modules.${module}`);
        return (
          <fieldset key={module} className="rounded-lg border border-slate-200 bg-white p-4">
            <legend className="sr-only">{moduleLabel}</legend>
            <Checkbox
              label={<span className="font-medium">{moduleLabel}</span>}
              aria-label={tPage("selectAll", { module: moduleLabel })}
              checked={selected === perms.length}
              indeterminate={selected > 0 && selected < perms.length}
              disabled={!editable}
              onChange={(e) => toggle(perms, e.target.checked)}
            />
            <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 pl-6">
              {PERMISSION_MODULES[module].map((action) => {
                const perm = `${module}:${action}`;
                const allowed = grantable.has(perm);
                return (
                  <Checkbox
                    key={perm}
                    label={t(`actions.${action}`)}
                    hint={!readOnly && !allowed ? tPage("notGrantable") : undefined}
                    checked={value.has(perm)}
                    disabled={readOnly || !allowed}
                    onChange={(e) => toggle([perm], e.target.checked)}
                  />
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
