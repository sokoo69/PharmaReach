import { AsyncLocalStorage } from "node:async_hooks";

export type TenantContext = { tenantId: string };

const storage = new AsyncLocalStorage<TenantContext>();

/**
 * Run fn with tenantId bound. tenantId must come from the session, never from the request body.
 * Prisma queries are lazy (they run on .then()), so the result is awaited inside the context:
 * `runWithTenant(id, () => db.role.count())` is safe.
 */
export function runWithTenant<T>(tenantId: string, fn: () => T | PromiseLike<T>): Promise<T> {
  if (!tenantId) return Promise.reject(new Error("runWithTenant: tenantId is required"));
  return storage.run({ tenantId }, () => {
    try {
      const result = fn();
      // The executor runs synchronously, so .then is called while the context is active.
      return new Promise<T>((resolve, reject) => {
        if (result && typeof (result as PromiseLike<T>).then === "function") {
          (result as PromiseLike<T>).then(resolve, reject);
        } else {
          resolve(result as T);
        }
      });
    } catch (err) {
      return Promise.reject(err);
    }
  });
}

export function getTenantId(): string {
  const ctx = storage.getStore();
  if (!ctx) throw new Error("No tenant context. Wrap the call in runWithTenant().");
  return ctx.tenantId;
}
