import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPORT_MAX_ROWS, skipTake } from "@/lib/pagination";
import { Prisma } from "@/generated/prisma/client";
import type { ProductData, ProductDto, ProductListQuery, PromotionData } from "./schema";

const select = {
  id: true,
  code: true,
  name: true,
  price: true,
  isFocus: true,
  literatureUrl: true,
} as const;

type Row = Omit<ProductDto, "price"> & { price: Prisma.Decimal };
const toDto = (r: Row): ProductDto => ({ ...r, price: r.price.toFixed(2) });

/** Export is capped so one request cannot pull an unbounded table. */
export const EXPORT_LIMIT = EXPORT_MAX_ROWS;

function listWhere(query: Pick<ProductListQuery, "q" | "focus">): Prisma.ProductWhereInput {
  return {
    deletedAt: null,
    ...(query.focus && { isFocus: query.focus === "focus" }),
    ...(query.q && {
      OR: [
        { code: { contains: query.q, mode: "insensitive" } },
        { name: { contains: query.q, mode: "insensitive" } },
      ],
    }),
  };
}

export async function listProducts(
  query: ProductListQuery,
): Promise<{ items: ProductDto[]; total: number }> {
  const where = listWhere(query);
  const [rows, total] = await Promise.all([
    db.product.findMany({ where, select, orderBy: { name: "asc" }, ...skipTake(query) }),
    db.product.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

export async function countProducts(query: Pick<ProductListQuery, "q" | "focus">): Promise<number> {
  return db.product.count({ where: listWhere(query) });
}

/** Every matching product (same filters as the list), for export. */
export async function exportProducts(
  query: Pick<ProductListQuery, "q" | "focus">,
): Promise<ProductDto[]> {
  const rows = await db.product.findMany({
    where: listWhere(query),
    select,
    orderBy: { name: "asc" },
    take: EXPORT_LIMIT,
  });
  return rows.map(toDto);
}

async function findProduct(id: string): Promise<ProductDto> {
  const row = await db.product.findFirst({ where: { id, deletedAt: null }, select });
  if (!row) throw new AppError("NOT_FOUND", "Product not found");
  return toDto(row);
}

export const getProduct = findProduct;

const codeTaken = () =>
  new AppError("CONFLICT", "This code is already used", { field: "code", reason: "code_taken" });

/** Codes are unique per tenant, including soft-deleted products (they stay reserved). */
async function assertCodeFree(code: string, exceptId?: string): Promise<void> {
  const clash = await db.product.findFirst({
    where: { code, NOT: { id: exceptId } },
    select: { id: true },
  });
  if (clash) throw codeTaken();
}

/** The unique index is the final guard against two concurrent writes. */
async function guardUnique<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw codeTaken();
    }
    throw err;
  }
}

const auditProduct = (
  actor: SessionUser,
  meta: RequestMeta,
  action: string,
  id: string,
  before?: ProductDto,
  after?: ProductDto,
) => {
  const snap = (p?: ProductDto) =>
    p && {
      code: p.code,
      name: p.name,
      price: p.price,
      isFocus: p.isFocus,
      literatureUrl: p.literatureUrl,
    };
  return audit(actor, meta, {
    entity: "Product",
    entityId: id,
    action,
    before: snap(before),
    after: snap(after),
  });
};

export async function createProduct(
  actor: SessionUser,
  data: ProductData,
  meta: RequestMeta,
): Promise<ProductDto> {
  await assertCodeFree(data.code);
  const created = toDto(
    await guardUnique(() =>
      db.product.create({ data: { ...data, price: new Prisma.Decimal(data.price) }, select }),
    ),
  );
  await auditProduct(actor, meta, "product.create", created.id, undefined, created);
  return created;
}

export async function updateProduct(
  actor: SessionUser,
  id: string,
  data: ProductData,
  meta: RequestMeta,
): Promise<ProductDto> {
  const before = await findProduct(id);
  if (data.code !== before.code) await assertCodeFree(data.code, id);
  const after = toDto(
    await guardUnique(() =>
      db.product.update({
        where: { id },
        data: { ...data, price: new Prisma.Decimal(data.price) },
        select,
      }),
    ),
  );
  await auditProduct(actor, meta, "product.update", id, before, after);
  return after;
}

/** Focus flag and literature link only (marketing). */
export async function setPromotion(
  actor: SessionUser,
  id: string,
  { isFocus, literatureUrl }: PromotionData,
  meta: RequestMeta,
): Promise<ProductDto> {
  const before = await findProduct(id);
  const after = toDto(
    await db.product.update({ where: { id }, data: { isFocus, literatureUrl }, select }),
  );
  await auditProduct(actor, meta, "product.update", id, before, after);
  return after;
}

/** Soft delete (master data). History that references the product keeps working. */
export async function deleteProduct(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await findProduct(id);
  await db.product.update({ where: { id }, data: { deletedAt: new Date() } });
  await auditProduct(actor, meta, "product.delete", id, before);
}
