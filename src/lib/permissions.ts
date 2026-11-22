/** Permission catalog. Format: <module>:<action>. Checked with can(user, perm) in rbac.ts. */
export const PERMISSIONS = [
  "tenant:manage",
  "user:read",
  "user:create",
  "user:update",
  "user:delete",
  "role:read",
  "role:manage",
  "audit:read",
  "org:read",
  "org:manage",
  "product:read",
  "product:manage",
  "doctor:read",
  "doctor:create",
  "doctor:update",
  "doctor:delete",
  "pharmacy:read",
  "pharmacy:create",
  "pharmacy:update",
  "pharmacy:delete",
  "tourplan:read",
  "tourplan:create",
  "tourplan:approve",
  "dcr:read",
  "dcr:create",
  "sample:read",
  "sample:allocate",
  "sample:issue",
  "order:read",
  "order:create",
  "order:approve",
  "order:dispatch",
  "inventory:read",
  "inventory:manage",
  "payment:read",
  "payment:create",
  "target:read",
  "target:manage",
  "incentive:read",
  "incentive:manage",
  "expense:read",
  "expense:create",
  "expense:approve",
  "attendance:read",
  "leave:create",
  "leave:approve",
  "report:read",
  "report:export",
  "notification:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type SystemRoleKey =
  | "ADMIN"
  | "HQ_MANAGER"
  | "REGIONAL_MANAGER"
  | "AREA_MANAGER"
  | "MPO"
  | "DEPOT_MANAGER"
  | "ACCOUNTS";

const READ_ALL = PERMISSIONS.filter((p) => p.endsWith(":read"));

const MANAGER: Permission[] = [
  ...READ_ALL,
  "tourplan:approve",
  "order:approve",
  "expense:approve",
  "leave:approve",
  "sample:allocate",
  "report:export",
];

/** Seeded per tenant. Display names come from next-intl key `roles.<key>`; name is the stored fallback. */
export const SYSTEM_ROLES: Record<
  SystemRoleKey,
  { name: string; permissions: readonly Permission[] }
> = {
  ADMIN: { name: "Admin", permissions: PERMISSIONS },
  HQ_MANAGER: {
    name: "HQ Manager",
    permissions: [...MANAGER, "target:manage", "incentive:manage", "product:manage"],
  },
  REGIONAL_MANAGER: { name: "Regional Manager", permissions: MANAGER },
  AREA_MANAGER: { name: "Area Manager", permissions: MANAGER },
  MPO: {
    name: "MPO",
    permissions: [
      "product:read",
      "doctor:read",
      "doctor:create",
      "doctor:update",
      "pharmacy:read",
      "pharmacy:create",
      "pharmacy:update",
      "tourplan:read",
      "tourplan:create",
      "dcr:read",
      "dcr:create",
      "sample:read",
      "sample:issue",
      "order:read",
      "order:create",
      "target:read",
      "incentive:read",
      "expense:read",
      "expense:create",
      "attendance:read",
      "leave:create",
      "notification:read",
    ],
  },
  DEPOT_MANAGER: {
    name: "Depot Manager",
    permissions: [
      "product:read",
      "pharmacy:read",
      "order:read",
      "order:dispatch",
      "inventory:read",
      "inventory:manage",
      "report:read",
      "report:export",
      "notification:read",
    ],
  },
  ACCOUNTS: {
    name: "Accounts",
    permissions: [
      "pharmacy:read",
      "order:read",
      "payment:read",
      "payment:create",
      "expense:read",
      "expense:approve",
      "incentive:read",
      "report:read",
      "report:export",
      "notification:read",
    ],
  },
};
