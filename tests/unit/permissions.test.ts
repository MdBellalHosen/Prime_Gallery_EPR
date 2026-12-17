import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, can, covers, DEFAULT_ROLES, type Access } from "@/modules/access/permissions";

const role = (name: string): Access => {
  const r = DEFAULT_ROLES.find((d) => d.nameEn === name)!;
  return { isAdmin: Boolean(r.isAdmin), permissions: new Set(r.permissions) };
};

describe("permissions", () => {
  it("has the 31 permissions of PRD 6.12, each once", () => {
    expect(ALL_PERMISSIONS).toHaveLength(31);
    expect(new Set(ALL_PERMISSIONS).size).toBe(31);
  });

  it("lets the Admin do everything", () => {
    expect(ALL_PERMISSIONS.every((p) => can(role("Admin"), p))).toBe(true);
  });

  it.each(["Cashier", "Salesperson", "Stock keeper"])("hides cost and profit from the %s", (name) => {
    expect(can(role(name), "cost.view")).toBe(false);
  });
});

describe("covers: nobody hands out more power than they have", () => {
  it("stops a manager from making an Admin or a role with settings access", () => {
    const manager = role("Manager");
    expect(covers(manager, { isAdmin: true, permissions: [] })).toBe(false);
    expect(covers(manager, { isAdmin: false, permissions: ["settings.manage"] })).toBe(false);
    expect(covers(manager, role("Cashier"))).toBe(true);
  });
});
