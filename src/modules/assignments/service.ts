import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import type { OrgNodeType } from "@/modules/org/schema";
import { effectiveOn } from "./effective";
import {
  ASSIGNABLE_TYPES,
  type AssignmentDto,
  type AssignmentHistory,
  type AssignmentKind,
} from "./schema";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
type Client = Db | Tx;

const nodeSelect = { id: true, type: true, code: true, name: true, deletedAt: true } as const;
type NodeRow = {
  id: string;
  type: OrgNodeType;
  code: string;
  name: string;
  deletedAt: Date | null;
};
type Row = { id: string; startDate: Date; endDate: Date | null; node: NodeRow };

/** One shape for both tables (they differ only in column names). Oldest first. */
async function listRows(c: Client, kind: AssignmentKind, personId: string): Promise<Row[]> {
  const base = {
    select: { id: true, startDate: true, endDate: true },
    orderBy: { startDate: "asc" },
  } as const;
  if (kind === "TERRITORY") {
    const rows = await c.territoryAssignment.findMany({
      where: { userId: personId },
      select: { ...base.select, territory: { select: nodeSelect } },
      orderBy: base.orderBy,
    });
    return rows.map(({ territory, ...r }) => ({ ...r, node: territory }));
  }
  const rows = await c.managerAssignment.findMany({
    where: { managerId: personId },
    select: { ...base.select, node: { select: nodeSelect } },
    orderBy: base.orderBy,
  });
  return rows;
}

async function closeRow(c: Client, kind: AssignmentKind, id: string, end: string): Promise<void> {
  const data = { endDate: dayToDate(end) };
  if (kind === "TERRITORY") await c.territoryAssignment.update({ where: { id }, data });
  else await c.managerAssignment.update({ where: { id }, data });
}

async function insertRow(
  c: Client,
  kind: AssignmentKind,
  personId: string,
  nodeId: string,
  start: string,
): Promise<string> {
  const startDate = dayToDate(start);
  const row =
    kind === "TERRITORY"
      ? await c.territoryAssignment.create({
          data: { userId: personId, territoryId: nodeId, startDate },
          select: { id: true },
        })
      : await c.managerAssignment.create({
          data: { managerId: personId, nodeId, startDate },
          select: { id: true },
        });
  return row.id;
}

const toDto = (kind: AssignmentKind, r: Row): AssignmentDto => ({
  id: r.id,
  kind,
  node: {
    id: r.node.id,
    type: r.node.type,
    code: r.node.code,
    name: r.node.name,
    deleted: r.node.deletedAt !== null,
  },
  startDate: dateToDay(r.startDate),
  endDate: r.endDate ? dateToDay(r.endDate) : null,
});

const ENTITY: Record<AssignmentKind, { entity: string; prefix: string }> = {
  TERRITORY: { entity: "TerritoryAssignment", prefix: "territory_assignment" },
  MANAGER: { entity: "ManagerAssignment", prefix: "manager_assignment" },
};

async function findPerson(id: string) {
  const person = await db.user.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, status: true },
  });
  if (!person) throw new AppError("NOT_FOUND", "User not found");
  return person;
}

/**
 * Serializable, so two concurrent assigns for one person cannot both pass the overlap check
 * (one fails and the caller retries).
 */
async function serializable<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(fn, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
      throw new AppError("CONFLICT", "Assignments changed meanwhile; try again", {
        reason: "retry",
      });
    }
    throw err;
  }
}

export async function getAssignmentHistory(personId: string): Promise<AssignmentHistory> {
  await findPerson(personId);
  const [territory, manager] = await Promise.all([
    listRows(db, "TERRITORY", personId),
    listRows(db, "MANAGER", personId),
  ]);
  return {
    TERRITORY: territory.reverse().map((r) => toDto("TERRITORY", r)),
    MANAGER: manager.reverse().map((r) => toDto("MANAGER", r)),
  };
}

/**
 * Assign a unit from `start`. When the person holds an open assignment this is a transfer: the open
 * row is closed on `start` and a new row starts on `start` (never overwritten, CLAUDE.md rule 3).
 */
export async function assign(
  actor: SessionUser,
  personId: string,
  input: { kind: AssignmentKind; nodeId: string; startDate: string },
  meta: RequestMeta,
): Promise<AssignmentDto> {
  const { kind, nodeId, startDate: start } = input;
  const person = await findPerson(personId);
  if (person.status === "DISABLED") {
    throw new AppError("VALIDATION", "Disabled users cannot be assigned", {
      reason: "user_disabled",
    });
  }
  const node = await db.orgNode.findFirst({
    where: { id: nodeId, deletedAt: null },
    select: nodeSelect,
  });
  if (!node) throw new AppError("NOT_FOUND", "Org unit not found", { field: "nodeId" });
  if (!ASSIGNABLE_TYPES[kind].includes(node.type)) {
    throw new AppError("VALIDATION", `A ${kind} assignment cannot point at a ${node.type}`, {
      field: "nodeId",
      reason: "node_type",
    });
  }

  const { id, closed } = await serializable(async (tx) => {
    const rows = await listRows(tx, kind, personId);
    const open = rows.find((r) => r.endDate === null);
    if (open) {
      if (open.node.id === nodeId) {
        throw new AppError("CONFLICT", "Already assigned to this unit", { reason: "same_node" });
      }
      if (start <= dateToDay(open.startDate)) {
        throw new AppError("VALIDATION", "Transfer date must be after the current start date", {
          field: "startDate",
          reason: "before_current",
        });
      }
      await closeRow(tx, kind, open.id, start);
    } else if (rows.some((r) => r.endDate && dateToDay(r.endDate) > start)) {
      throw new AppError("VALIDATION", "Overlaps an earlier assignment", {
        field: "startDate",
        reason: "overlap",
      });
    }
    return { id: await insertRow(tx, kind, personId, nodeId, start), closed: open ?? null };
  });

  const { entity, prefix } = ENTITY[kind];
  await audit(actor, meta, {
    entity,
    entityId: id,
    action: closed ? `${prefix}.transfer` : `${prefix}.create`,
    before: closed && {
      userId: personId,
      node: closed.node.code,
      startDate: dateToDay(closed.startDate),
      endDate: null,
    },
    after: { userId: personId, node: node.code, startDate: start, endDate: null },
  });
  const created = (await listRows(db, kind, personId)).find((r) => r.id === id);
  if (!created) throw new AppError("INTERNAL", "Assignment not found after create");
  return toDto(kind, created);
}

/** Close the open assignment on `end` (exclusive): the person holds no unit of this kind from then. */
export async function endAssignment(
  actor: SessionUser,
  personId: string,
  input: { kind: AssignmentKind; endDate: string },
  meta: RequestMeta,
): Promise<AssignmentDto> {
  const { kind, endDate: end } = input;
  await findPerson(personId);

  const open = await serializable(async (tx) => {
    const row = (await listRows(tx, kind, personId)).find((r) => r.endDate === null);
    if (!row) throw new AppError("NOT_FOUND", "No open assignment", { reason: "no_open" });
    if (end <= dateToDay(row.startDate)) {
      throw new AppError("VALIDATION", "End date must be after the start date", {
        field: "endDate",
        reason: "before_current",
      });
    }
    await closeRow(tx, kind, row.id, end);
    return row;
  });

  const { entity, prefix } = ENTITY[kind];
  await audit(actor, meta, {
    entity,
    entityId: open.id,
    action: `${prefix}.end`,
    before: { userId: personId, node: open.node.code, endDate: null },
    after: { userId: personId, node: open.node.code, endDate: end },
  });
  return toDto(kind, { ...open, endDate: dayToDate(end) });
}

/** Territory a user held at an instant (its Dhaka calendar day), or null. */
export async function getTerritoryAt(
  userId: string,
  at: Date,
): Promise<{ id: string; code: string; name: string } | null> {
  const rows = await listRows(db, "TERRITORY", userId);
  const days = rows.map((r) => ({
    node: r.node,
    startDate: dateToDay(r.startDate),
    endDate: r.endDate ? dateToDay(r.endDate) : null,
  }));
  const hit = effectiveOn(days, dhakaDate(at));
  return hit ? { id: hit.node.id, code: hit.node.code, name: hit.node.name } : null;
}

/** Units with a current or future assignment cannot be deleted. */
export async function countLiveAssignments(nodeId: string): Promise<number> {
  const live = { OR: [{ endDate: null }, { endDate: { gt: dayToDate(dhakaDate(new Date())) } }] };
  const [t, m] = await Promise.all([
    db.territoryAssignment.count({ where: { territoryId: nodeId, ...live } }),
    db.managerAssignment.count({ where: { nodeId, ...live } }),
  ]);
  return t + m;
}
