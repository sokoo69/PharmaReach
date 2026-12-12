"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListRolesQuery } from "@/modules/roles/api";
import { useRoleName } from "@/modules/roles/components/use-role-name";
import { useSetUserRolesMutation } from "../api";
import type { UserListItem } from "../schema";

type Props = {
  user: UserListItem;
  actorPermissions: readonly string[];
  onClose: () => void;
};

export function AssignRolesModal({ user, actorPermissions, onClose }: Props) {
  const t = useTranslations("usersPage");
  const tRoles = useTranslations("rolesPage");
  const tCommon = useTranslations("common");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const { data: roles = [], isLoading } = useListRolesQuery();
  const [setUserRoles, { isLoading: saving, error }] = useSetUserRolesMutation();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(user.roles.map((r) => r.id)));

  const held = useMemo(() => new Set(actorPermissions), [actorPermissions]);
  /** A role can be added or removed only if the actor holds all of its permissions. */
  const canTouch = (permissions: string[]) => permissions.every((p) => held.has(p));

  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  const save = async () => {
    const result = await setUserRoles({ id: user.id, body: { roleIds: [...selected] } });
    if (!("error" in result)) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("assignTitle", { name: user.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button onClick={save} loading={saving}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">{t("assignHint")}</p>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage(error)}
          </p>
        )}
        {isLoading ? (
          <p className="text-sm text-slate-500">{tCommon("loading")}</p>
        ) : (
          <div className="flex max-h-80 flex-col gap-3 overflow-y-auto">
            {roles.map((role) => {
              const allowed = canTouch(role.permissions);
              return (
                <Checkbox
                  key={role.id}
                  label={
                    <>
                      {roleName(role)}
                      <span className="ml-2 text-xs text-slate-500">
                        {role.isSystem ? tRoles("system") : tRoles("custom")} ·{" "}
                        <Num value={role.permissions.length} />
                      </span>
                    </>
                  }
                  hint={allowed ? undefined : tRoles("notGrantable")}
                  checked={selected.has(role.id)}
                  disabled={!allowed}
                  onChange={(e) => toggle(role.id, e.target.checked)}
                />
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
