/**
 * Permission catalog, grouped by module. A permission string is `<module>:<action>`.
 * Use the typed constants (PERMS.doctor.create) instead of string literals.
 */
export const PERMISSION_MODULES = {
  settings: ["manage"],
  /** Subscription page: plan, payments and invoices of the company. */
  billing: ["manage"],
  user: ["read", "create", "update", "delete"],
  role: ["read", "manage", "assign"],
  audit: ["read"],
  /** national: see data of every territory (else limited to own assignments, see scope.ts). */
  org: ["read", "manage", "national"],
  product: ["read", "manage"],
  doctor: ["read", "create", "update", "delete"],
  /** credit: set a pharmacy's credit limit and status (ACTIVE / INACTIVE / BLOCKED). */
  pharmacy: ["read", "create", "update", "delete", "credit"],
  tourplan: ["read", "create", "approve"],
  /** review: decide flagged visits (src/modules/visit-risk). */
  dcr: ["read", "create", "review"],
  sample: ["read", "allocate", "issue", "reconcile"],
  order: ["read", "create", "approve", "dispatch", "deliver"],
  return: ["read", "create", "approve"],
  /** manage: create/edit depots and assign their staff (also sees every depot). */
  depot: ["read", "manage"],
  /** portal: the distributor's own portal (/portal), limited to the distributor the user is linked to. */
  distributor: ["read", "manage", "portal"],
  /** Depot stock. Without depot:manage or org:national, limited to the user's own depot. */
  inventory: ["read", "manage"],
  payment: ["read", "create"],
  sales: ["read", "import"],
  target: ["read", "manage"],
  /** manage: propose the policy, calculate, freeze, resolve disputes; approve: approve the policy
   *  and reopen a frozen month (National Sales Manager); dispute: flag one's own result (MPO);
   *  payout: record that a frozen month was paid (Accounts). */
  incentive: ["read", "manage", "approve", "dispute", "payout"],
  /** approve: line manager decides claims in scope; reimburse: Accounts marks approved claims paid. */
  expense: ["read", "create", "approve", "reimburse"],
  attendance: ["read"],
  leave: ["read", "create", "approve"],
  report: ["read", "export"],
  notification: ["read"],
} as const satisfies Record<string, readonly string[]>;

type Modules = typeof PERMISSION_MODULES;
export type PermissionModule = keyof Modules;
export type Permission = {
  [M in PermissionModule]: `${M}:${Modules[M][number]}`;
}[PermissionModule];

type PermissionConstants = {
  [M in PermissionModule]: { [A in Modules[M][number]]: `${M}:${A}` };
};

/** PERMS.doctor.create === "doctor:create" */
export const PERMS = Object.fromEntries(
  Object.entries(PERMISSION_MODULES).map(([module, actions]) => [
    module,
    Object.fromEntries(actions.map((action) => [action, `${module}:${action}`])),
  ]),
) as PermissionConstants;

export const PERMISSIONS: readonly Permission[] = Object.entries(PERMISSION_MODULES).flatMap(
  ([module, actions]) => actions.map((action) => `${module}:${action}` as Permission),
);

const PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSIONS);

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && PERMISSION_SET.has(value);
}

const P = PERMS;
const READ_ALL = PERMISSIONS.filter((p) => p.endsWith(":read"));

export type SystemRoleKey =
  | "SUPER_ADMIN"
  | "NATIONAL_SALES_MANAGER"
  | "REGIONAL_MANAGER"
  | "AREA_MANAGER"
  | "MPO"
  | "PRODUCT_MANAGER"
  | "DEPOT_MANAGER"
  | "DISTRIBUTOR"
  | "ACCOUNTS_HR";

const LINE_MANAGER: Permission[] = [
  P.org.read,
  P.user.read,
  P.product.read,
  P.doctor.read,
  P.doctor.create,
  P.doctor.update,
  P.pharmacy.read,
  P.pharmacy.create,
  P.pharmacy.update,
  P.tourplan.read,
  // Managers plan their own field days too; their plans go one level up (src/modules/tour-plans).
  P.tourplan.create,
  P.tourplan.approve,
  P.dcr.read,
  P.dcr.review,
  P.sample.read,
  P.sample.allocate,
  P.sample.reconcile,
  P.order.read,
  P.order.approve,
  P.return.read,
  P.inventory.read,
  P.target.read,
  P.incentive.read,
  P.expense.read,
  P.expense.approve,
  P.attendance.read,
  P.leave.read,
  P.leave.approve,
  P.report.read,
  P.report.export,
  P.notification.read,
];

/**
 * Predefined roles, seeded per tenant (Role.isSystem = true, read-only in the UI).
 * Display names come from next-intl `roles.<key>`; `name` is the stored fallback.
 * SUPER_ADMIN is the company's top admin inside a tenant, not the platform owner (User.isSuperAdmin).
 */
export const SYSTEM_ROLES: Record<
  SystemRoleKey,
  { name: string; permissions: readonly Permission[] }
> = {
  SUPER_ADMIN: { name: "Super Admin", permissions: PERMISSIONS },
  NATIONAL_SALES_MANAGER: {
    name: "National Sales Manager",
    permissions: [
      ...new Set([
        ...READ_ALL,
        ...LINE_MANAGER,
        P.org.manage,
        P.org.national,
        P.depot.manage,
        P.distributor.manage,
        P.pharmacy.credit,
        P.target.manage,
        P.sales.read,
        P.sales.import,
        P.incentive.manage,
        P.incentive.approve,
        P.return.approve,
      ]),
    ],
  },
  REGIONAL_MANAGER: { name: "Regional Manager", permissions: LINE_MANAGER },
  AREA_MANAGER: { name: "Area Manager", permissions: LINE_MANAGER },
  MPO: {
    name: "MPO",
    permissions: [
      P.product.read,
      P.doctor.read,
      P.doctor.create,
      P.doctor.update,
      P.pharmacy.read,
      P.pharmacy.create,
      P.pharmacy.update,
      P.tourplan.read,
      P.tourplan.create,
      P.dcr.read,
      P.dcr.create,
      P.sample.read,
      P.sample.issue,
      P.order.read,
      P.order.create,
      P.return.read,
      P.return.create,
      P.target.read,
      P.incentive.read,
      P.incentive.dispute,
      P.expense.read,
      P.expense.create,
      P.attendance.read,
      P.leave.read,
      P.leave.create,
      P.notification.read,
    ],
  },
  PRODUCT_MANAGER: {
    name: "Product Manager",
    permissions: [
      P.org.national,
      P.product.read,
      P.product.manage,
      P.doctor.read,
      P.dcr.read,
      P.sample.read,
      P.sample.allocate,
      P.inventory.read,
      P.sales.read,
      P.target.read,
      P.target.manage,
      P.report.read,
      P.report.export,
      P.notification.read,
    ],
  },
  DEPOT_MANAGER: {
    name: "Depot Manager",
    permissions: [
      P.product.read,
      P.pharmacy.read,
      P.order.read,
      P.order.approve,
      P.order.dispatch,
      P.order.deliver,
      P.return.read,
      P.return.approve,
      P.depot.read,
      P.distributor.read,
      P.distributor.manage,
      P.inventory.read,
      P.inventory.manage,
      P.payment.read,
      P.report.read,
      P.report.export,
      P.notification.read,
    ],
  },
  // External people: only their portal, no company screens or lists.
  DISTRIBUTOR: {
    name: "Distributor",
    permissions: [P.distributor.portal, P.notification.read],
  },
  ACCOUNTS_HR: {
    name: "Accounts / HR",
    permissions: [
      P.org.national,
      P.user.read,
      P.pharmacy.read,
      P.pharmacy.credit,
      P.depot.read,
      P.distributor.read,
      P.order.read,
      P.order.approve,
      P.payment.read,
      P.payment.create,
      P.sales.read,
      P.incentive.read,
      P.incentive.manage,
      P.incentive.payout,
      P.expense.read,
      P.expense.reimburse,
      P.attendance.read,
      P.leave.read,
      P.leave.approve,
      P.report.read,
      P.report.export,
      P.notification.read,
    ],
  },
};

export const SYSTEM_ROLE_KEYS = Object.keys(SYSTEM_ROLES) as SystemRoleKey[];
