import type { RouteAccess } from "@/lib/api";

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Method = (typeof METHODS)[number];
export type Handler = ((
  req: unknown,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>) & { access?: RouteAccess };
export type Route = { name: string; path: string; method: Method; handler: Handler };

/** Every route handler under /api/v1, read from the files: a new route is covered at once. */
export async function loadRoutes(): Promise<Route[]> {
  const modules = import.meta.glob<Record<string, Handler>>("/src/app/api/v1/**/route.ts");
  const loaded = await Promise.all(
    Object.entries(modules).map(async ([file, load]) => {
      const path = file.replace("/src/app/api/v1/", "").replace(/\/route\.ts$/, "");
      const mod = await load();
      return METHODS.filter((m) => mod[m]).map((method) => ({
        name: `${method} ${path}`,
        path,
        method,
        handler: mod[method],
      }));
    }),
  );
  return loaded.flat().sort((a, b) => a.name.localeCompare(b.name));
}
