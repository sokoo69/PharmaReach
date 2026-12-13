import { z } from "zod";

/** Keeps skip well inside what the database accepts. */
export const MAX_PAGE = 100_000;

/**
 * A yes/no filter. Also takes a real boolean: an export stores its parsed filters with the job and
 * parses them again when it runs.
 */
export const queryFlag = z.union([
  z.boolean(),
  z.enum(["true", "false"]).transform((v) => v === "true"),
]);

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export function parseListQuery(searchParams: URLSearchParams): ListQuery {
  return listQuerySchema.parse(Object.fromEntries(searchParams));
}

export const skipTake = ({ page, pageSize }: ListQuery) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});

/** Most rows one export may contain (background exports included). */
export const EXPORT_MAX_ROWS = 50_000;
