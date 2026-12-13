import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { getTenantId } from "./tenant-context";

/** Models without tenantId. Every other model is tenant-scoped by default. */
const GLOBAL_MODELS: ReadonlySet<string> = new Set<Prisma.ModelName>(["Tenant", "Plan"]);

const WHERE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);
const CREATE_OPS = new Set(["create", "createMany", "createManyAndReturn"]);
const UPDATE_OPS = new Set(["update", "updateMany", "updateManyAndReturn"]);

type Args = Record<string, unknown>;

function withTenant(data: unknown, tenantId: string): unknown {
  if (Array.isArray(data)) return data.map((row: Args) => ({ ...row, tenantId }));
  return { ...(data as Args), tenantId };
}

/** Rows can never be moved to another tenant through update data. */
function withoutTenant(data: unknown): unknown {
  if (!data || typeof data !== "object") return data;
  const { tenantId: _ignored, ...rest } = data as Args;
  void _ignored;
  return rest;
}

/**
 * Adds tenantId (from the tenant context) to where of reads/updates/deletes and to data of creates.
 * Limits: nested writes and $queryRaw are not scoped; use scalar foreign keys and top-level writes.
 */
export const tenantScope = Prisma.defineExtension({
  name: "tenant-scope",
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        if (GLOBAL_MODELS.has(model)) return query(args);

        const tenantId = getTenantId();
        const next: Args = { ...(args as Args) };

        if (WHERE_OPS.has(operation))
          next.where = { ...(next.where as Args | undefined), tenantId };
        if (CREATE_OPS.has(operation)) next.data = withTenant(next.data, tenantId);
        if (UPDATE_OPS.has(operation)) next.data = withoutTenant(next.data);
        if (operation === "upsert") {
          next.create = withTenant(next.create, tenantId);
          next.update = withoutTenant(next.update);
        }

        return query(next as typeof args);
      },
    },
  },
});

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  // Connections per process (default 10). Keep it small where many short-lived instances run.
  const max = Number.parseInt(process.env.DATABASE_POOL_MAX ?? "", 10) || 10;
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max }) });
}

const globalForPrisma = globalThis as unknown as { prismaBase?: PrismaClient };
const base = globalForPrisma.prismaBase ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prismaBase = base;

/** Tenant-scoped client. Use this everywhere. Requires runWithTenant(). */
export const db = base.$extends(tenantScope);
export type Db = typeof db;

/** Unscoped client. Super Admin routes, seed and platform jobs only. */
export const unscopedDb = base;
