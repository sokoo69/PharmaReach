/**
 * Exports against the real database and Redis (npm run test:int). Headlines: an export holds the
 * same rows as the screen (scope), needs the screen's permissions, is audited, large ones are
 * built by the worker with the requester's current rights, and only the requester can download.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { storage } from "@/lib/storage";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { downloadExport, getExportJob, processExport, startExport } from "./service";

// Anything above 3 rows goes to the background in this test.
vi.mock("./schema", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./schema")>()),
  SYNC_EXPORT_ROWS: 3,
}));

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, am: SessionUser, nsm: SessionUser;
const ids: Record<string, string> = {};
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
const csvLines = (bytes: Uint8Array) =>
  new TextDecoder().decode(bytes).replace(/^﻿/, "").trim().split(/\r?\n/);

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Exports test", slug: `exports-${Date.now()}` },
    })
  ).id;
  // Report exports are a paid feature.
  const plan = await unscopedDb.plan.findUniqueOrThrow({ where: { code: "ENTERPRISE" } });
  await unscopedDb.subscription.create({
    data: { tenantId, planId: plan.id, status: "ACTIVE", startDate: new Date() },
  });
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  await inTenant(async () => {
    const node = async (type: string, code: string, parentId?: string) =>
      (
        await createOrgNode(
          admin,
          orgNodeCreateSchema.parse({ type, code, name: `Unit ${code}`, parentId }),
          meta,
        )
      ).id;
    ids.z = await node("ZONE", "Z");
    ids.r = await node("REGION", "R", ids.z);
    ids.a1 = await node("AREA", "A1", ids.r);
    ids.a2 = await node("AREA", "A2", ids.r);
    ids.t1 = await node("TERRITORY", "T1", ids.a1);
    ids.t2 = await node("TERRITORY", "T2", ids.a2);
    let n = 0;
    const person = async (name: string, role: keyof typeof SYSTEM_ROLES) => {
      const id = (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88017${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
      // The worker re-loads the requester's permissions from their roles.
      const r = await db.role.create({ data: { name: `${role} ${n}` }, select: { id: true } });
      await db.rolePermission.createMany({
        data: SYSTEM_ROLES[role].permissions.map((permission) => ({ roleId: r.id, permission })),
      });
      await db.userRole.create({ data: { userId: id, roleId: r.id } });
      return asRole(id, role);
    };
    mpo = await person("MPO", "MPO");
    am = await person("Area Manager", "AREA_MANAGER");
    nsm = await person("NSM", "NATIONAL_SALES_MANAGER");
    const start = addDays(today, -30);
    await assign(admin, mpo.id, { kind: "TERRITORY", nodeId: ids.t1!, startDate: start }, meta);
    await assign(admin, am.id, { kind: "MANAGER", nodeId: ids.a1!, startDate: start }, meta);
    const doctor = (name: string, territoryId: string) =>
      createDoctor(
        admin,
        doctorInputSchema.parse({
          name,
          specialty: "Medicine",
          degree: "MBBS",
          doctorClass: "A",
          territoryId,
          chambers: [{ name: "Chamber", ...CHAMBER }],
        }),
        meta,
      );
    for (const name of ["Dr A", "Dr B"]) await doctor(name, ids.t1!);
    for (const name of ["Dr C", "Dr D", "Dr E"]) await doctor(name, ids.t2!);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  const files = await unscopedDb.exportJob.findMany({ where: w, select: { fileKey: true } });
  for (const f of files)
    if (f.fileKey)
      await storage()
        .delete(f.fileKey)
        .catch(() => undefined);
  for (const m of [
    "subscription",
    "exportJob",
    "auditLog",
    "doctor",
    "userRole",
    "rolePermission",
    "role",
    "territoryAssignment",
    "managerAssignment",
    "user",
  ] as const) {
    await (unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany(
      { where: w },
    );
  }
  for (const type of ["TERRITORY", "AREA", "REGION", "ZONE"] as const)
    await unscopedDb.orgNode.deleteMany({ where: { ...w, type } });
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("exports", () => {
  it("small exports come back at once, within scope, and are audited", async () => {
    const r = await inTenant(() => startExport(am, "doctors", "CSV", {}, "en", meta));
    if (r.kind !== "file") throw new Error("expected a file");
    const lines = csvLines(r.file.bytes);
    expect(lines[0]).toBe(
      "Doctor's name,Specialty,Degrees,Class,Territory,Birthday,Marriage anniversary,Chambers",
    );
    expect(lines.slice(1).map((l) => l.split(",")[0])).toEqual(["Dr A", "Dr B"]);
    expect(r.file.fileName).toBe(`doctors-${today}.csv`);
    const log = await inTenant(() =>
      db.auditLog.findFirst({ where: { actorId: am.id, action: "export.download" } }),
    );
    expect(log?.entityId).toBe("doctors");

    const pdf = await inTenant(() =>
      startExport(
        nsm,
        "report.territory-comparison",
        "PDF",
        { from: today, to: today },
        "bn",
        meta,
      ),
    );
    if (pdf.kind !== "file") throw new Error("expected a file");
    expect(new TextDecoder().decode(pdf.file.bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("needs the screen's permissions and a known export", async () => {
    expect(
      await reasonOf(
        inTenant(() =>
          startExport(mpo, "report.call-average", "CSV", { from: today, to: today }, "en", meta),
        ),
      ),
    ).toBe("FORBIDDEN");
    expect(await reasonOf(inTenant(() => startExport(nsm, "nope", "CSV", {}, "en", meta)))).toBe(
      "NOT_FOUND",
    );
    // Bad filters: the zod error becomes a 400 VALIDATION in the route.
    await expect(
      inTenant(() => startExport(nsm, "report.call-average", "CSV", { from: "x" }, "en", meta)),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("large exports run in the background; only the requester downloads", async () => {
    const r = await inTenant(() => startExport(nsm, "doctors", "XLSX", {}, "en", meta));
    if (r.kind !== "job") throw new Error("expected a job");
    expect(r.job.status).toBe("QUEUED");
    await processExport({ exportId: r.job.id, tenantId });
    const job = await inTenant(() => getExportJob(nsm, r.job.id));
    expect(job).toMatchObject({ status: "DONE", rowCount: 5, fileName: `doctors-${today}.xlsx` });
    const file = await inTenant(() => downloadExport(nsm, r.job.id, meta));
    expect(new TextDecoder().decode(file.bytes.slice(0, 2))).toBe("PK");
    expect(await reasonOf(inTenant(() => downloadExport(am, r.job.id, meta)))).toBe("NOT_FOUND");
    expect(await reasonOf(inTenant(() => getExportJob(am, r.job.id)))).toBe("NOT_FOUND");
  });

  it("the worker uses the requester's current rights", async () => {
    // Queued while allowed (simulated): the MPO's roles do not include report:export.
    const job = await inTenant(() =>
      db.exportJob.create({
        data: {
          createdById: mpo.id,
          key: "report.call-average",
          format: "CSV",
          params: { from: today, to: today },
          locale: "en",
        },
      }),
    );
    await processExport({ exportId: job.id, tenantId });
    const after = await inTenant(() => getExportJob(mpo, job.id));
    expect(after).toMatchObject({ status: "FAILED", failureCode: "permission" });
  });
});
