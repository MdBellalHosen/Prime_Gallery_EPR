import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { assertAdminLeft, LastAdminError, lockAdmins } from "@/modules/access/admins";
import { writeAudit } from "@/modules/system/audit";
import { listTrash, moveToTrash, planDelete, purgeTrash, restoreRows } from "@/modules/system/trash";
import { actor, hasDatabase, makeRole, makeUser, reset } from "./helpers";

const names = (rows: { label: string }[]) => rows.map((r) => r.label).sort();

describe.skipIf(!hasDatabase)("delete, Trash and restore", () => {
  beforeEach(reset);
  afterAll(() => db.$disconnect());

  async function shop() {
    const admin = await makeRole("Admin", "admin");
    const manager = await makeRole("Manager", ["users.manage", "bulk.delete", "pos.access"]);
    const cashier = await makeRole("Cashier", ["pos.access"]);
    const accountant = await makeRole("Accountant", ["cost.view"]);
    return {
      roles: { admin, manager, cashier, accountant },
      owner: await makeUser("Owner", admin.id),
      mina: await makeUser("Mina", manager.id),
      rakib: await makeUser("Rakib", cashier.id),
      sumon: await makeUser("Sumon", cashier.id),
      farida: await makeUser("Farida", accountant.id),
    };
  }

  it("skips yourself and anyone with more access, and says why", async () => {
    const s = await shop();
    const manager = actor(s.mina, ["users.manage", "bulk.delete", "pos.access"]);
    const plan = await planDelete(db, manager, "user", { all: true, q: "" });
    expect(names(plan.remove)).toEqual(["Rakib", "Sumon"]);
    expect(Object.fromEntries(plan.skipped.map((r) => [r.label, r.reason]))).toEqual({
      Mina: "self",
      Owner: "higherRole",
      Farida: "higherRole",
    });
  });

  it("deletes only what matches the search", async () => {
    const s = await shop();
    const plan = await planDelete(db, actor(s.owner, "admin"), "user", { all: true, q: "rak" });
    expect(names(plan.remove)).toEqual(["Rakib"]);
  });

  it("keeps a role that staff still use, and the Admin role", async () => {
    const s = await shop();
    const spare = await makeRole("Spare", []);
    const plan = await planDelete(db, actor(s.owner, "admin"), "role", { all: true, q: "" });
    expect(plan.remove).toEqual([{ id: spare.id, label: "Spare" }]);
    expect(plan.skipped.find((r) => r.label === "Admin")?.reason).toBe("adminRole");
    expect(plan.skipped.find((r) => r.label === "Cashier")?.reason).toBe("roleInUse");
  });

  it("logs deleted staff out, and restores them together", async () => {
    const s = await shop();
    const owner = actor(s.owner, "admin");
    await db.session.create({ data: { userId: s.rakib.id, token: "t", expiresAt: new Date(Date.now() + 1e6) } });
    await moveToTrash(db, owner, "user", [
      { id: s.rakib.id, label: "Rakib" },
      { id: s.sumon.id, label: "Sumon" },
    ]);
    expect(await db.session.count()).toBe(0);
    expect(await db.user.count({ where: { deletedAt: null } })).toBe(3);

    const [batch] = await listTrash(db, owner);
    expect(names(batch.rows)).toEqual(["Rakib", "Sumon"]);
    await restoreRows(db, owner, batch);
    expect(await db.user.count({ where: { deletedAt: null } })).toBe(5);
    expect(await listTrash(db, owner)).toEqual([]);
  });

  it("asks for the role first when both were deleted", async () => {
    const s = await shop();
    const owner = actor(s.owner, "admin");
    await moveToTrash(db, owner, "user", [{ id: s.farida.id, label: "Farida" }]);
    await moveToTrash(db, owner, "role", [{ id: s.roles.accountant.id, label: "Accountant" }]);
    const users = (await listTrash(db, owner)).find((b) => b.entity === "user")!;
    expect(users.rows[0].blocked).toBe("roleInTrash");
    expect(await restoreRows(db, owner, users)).toEqual([]);
  });

  it("removes only old rows for good, users before their role", async () => {
    const s = await shop();
    const owner = actor(s.owner, "admin");
    await moveToTrash(db, owner, "user", [{ id: s.farida.id, label: "Farida" }]);
    await moveToTrash(db, owner, "role", [{ id: s.roles.accountant.id, label: "Accountant" }]);
    expect((await purgeTrash(db, new Date(Date.now() - 1e6))).count).toBe(0);
    expect((await purgeTrash(db, new Date())).count).toBe(2);
  });

  it("never leaves the shop without an Admin, also when two Admins delete each other", async () => {
    const s = await shop();
    const second = await makeUser("Second", s.roles.admin.id);
    const remove = (target: { id: string; name: string }, by: { id: string; name: string }) =>
      db.$transaction(async (tx) => {
        await lockAdmins(tx);
        await moveToTrash(tx, actor(by, "admin"), "user", [{ id: target.id, label: target.name }]);
        await assertAdminLeft(tx);
      });
    const results = await Promise.allSettled([remove(second, s.owner), remove(s.owner, second)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(LastAdminError);
  });
});

describe.skipIf(!hasDatabase)("audit log", () => {
  it("cannot be edited or deleted, even with direct database access", async () => {
    await writeAudit(db, { id: null, name: "Test" }, { ip: "127.0.0.1", userAgent: null }, { action: "login", entity: "session" });
    await expect(db.auditLog.deleteMany()).rejects.toThrow(/append-only/);
    await expect(db.auditLog.updateMany({ data: { actorName: "x" } })).rejects.toThrow(/append-only/);
    await expect(db.$executeRaw`TRUNCATE audit_logs`).rejects.toThrow(/append-only/);
  });
});
