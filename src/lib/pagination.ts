import { z } from "zod";

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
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
