import { randomBytes } from "node:crypto";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { PERMS } from "@/lib/permissions";
import { can, missingPermissions } from "@/lib/rbac";
import { Prisma } from "@/generated/prisma/client";
import { withinPlan } from "@/modules/billing/access";
import type { UserCreateData, UserCreated, UserListItem, UserUpdateData } from "./schema";
import { assertRolesGrantable, toItem, userSelect } from "./service";

async function findUser(id: string) {
  const user = await db.user.findFirst({ where: { id, deletedAt: null }, select: userSelect });
  if (!user) throw new AppError("NOT_FOUND", "User not found");
  return user;
}

export async function getUser(id: string): Promise<UserListItem> {
  return toItem(await findUser(id));
}

/** Friendly field errors for this tenant; the global unique index catches the rest (P2002). */
async function assertContactFree(
  data: { email: string | null; phone: string | null },
  exceptId?: string,
): Promise<void> {
  for (const field of ["email", "phone"] as const) {
    const value = data[field];
    if (!value) continue;
    const clash = await db.user.findFirst({
      where: { [field]: value, NOT: { id: exceptId } },
      select: { id: true },
    });
    if (clash) throw contactTaken(field);
  }
}

const contactTaken = (field: "email" | "phone" | null) =>
  new AppError("CONFLICT", "Email or phone is already in use", {
    field,
    reason: "contact_taken",
  });

/** Email and phone are unique across all companies (they are login identifiers). */
async function guardUnique<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const target = JSON.stringify(err.meta ?? {});
      throw contactTaken(
        target.includes("email") ? "email" : target.includes("phone") ? "phone" : null,
      );
    }
    throw err;
  }
}

const roleNames = (u: UserListItem) => u.roles.map((r) => r.name).sort();
const snapshot = (u: UserListItem) => ({
  name: u.name,
  email: u.email,
  phone: u.phone,
  status: u.status,
  roles: roleNames(u),
});

/**
 * Users with an email get a generated temporary password (returned once). Phone-only users sign in
 * with an SMS OTP. Assigning roles at create also needs role:assign and the roles' permissions.
 */
export async function createUser(
  actor: SessionUser,
  data: UserCreateData,
  meta: RequestMeta,
): Promise<UserCreated> {
  if (data.roleIds.length) {
    if (!can(actor, PERMS.role.assign)) {
      throw new AppError("FORBIDDEN", "You cannot assign roles", { field: "roleIds" });
    }
    const found = await db.role.count({ where: { id: { in: data.roleIds }, deletedAt: null } });
    if (found !== data.roleIds.length) {
      throw new AppError("VALIDATION", "Unknown role", { field: "roleIds" });
    }
    await assertRolesGrantable(actor, data.roleIds);
  }
  await assertContactFree(data);

  const temporaryPassword = data.email ? randomBytes(12).toString("base64url") : null;
  const passwordHash = temporaryPassword ? await hashPassword(temporaryPassword) : null;

  const id = await guardUnique(() =>
    db.$transaction((tx) =>
      withinPlan(tx, async () => {
        const user = await tx.user.create({
          data: {
            name: data.name,
            email: data.email,
            phone: data.phone,
            status: data.status,
            passwordHash,
          },
          select: { id: true },
        });
        if (data.roleIds.length) {
          await tx.userRole.createMany({
            data: data.roleIds.map((roleId) => ({ userId: user.id, roleId })),
          });
        }
        return user.id;
      }),
    ),
  );

  const user = await getUser(id);
  await audit(actor, meta, {
    entity: "User",
    entityId: id,
    action: "user.create",
    after: snapshot(user),
  });
  return { user, temporaryPassword };
}

/**
 * Profile and status. Actors cannot change their own status (no self-lockout) and cannot edit users
 * holding permissions they lack: changing a stronger user's email or phone would allow a takeover.
 */
export async function updateUser(
  actor: SessionUser,
  id: string,
  data: UserUpdateData,
  meta: RequestMeta,
): Promise<UserListItem> {
  const before = toItem(await findUser(id));
  if (id === actor.id && data.status !== before.status) {
    throw new AppError("FORBIDDEN", "You cannot change your own status", { reason: "own_status" });
  }
  if (id !== actor.id) {
    const held = await db.rolePermission.findMany({
      where: { role: { userRoles: { some: { userId: id } } } },
      select: { permission: true },
      distinct: ["permission"],
    });
    const missing = missingPermissions(
      actor,
      held.map((p) => p.permission),
    );
    if (missing.length) {
      throw new AppError("FORBIDDEN", "This user has permissions you do not have", {
        reason: "higher_privilege",
      });
    }
  }
  await assertContactFree(data, id);

  await guardUnique(() =>
    db.$transaction((tx) =>
      // Enabling a disabled user takes a seat.
      withinPlan(tx, () =>
        tx.user.update({
          where: { id },
          data: { name: data.name, email: data.email, phone: data.phone, status: data.status },
        }),
      ),
    ),
  );
  const after = await getUser(id);
  await audit(actor, meta, {
    entity: "User",
    entityId: id,
    action: "user.update",
    before: snapshot(before),
    after: snapshot(after),
  });
  return after;
}
