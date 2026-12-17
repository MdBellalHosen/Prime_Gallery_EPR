import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clearAttempts, registerAttempt } from "@/modules/access/login-limit";
import { hasDatabase, reset } from "./helpers";

describe.skipIf(!hasDatabase)("login limit", () => {
  beforeEach(reset);

  it("stops after 5 tries, and only for that account and address", async () => {
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push((await registerAttempt(db, "a@example.com", "1.1.1.1")).allowed);
    expect(tries).toEqual([true, true, true, true, true, false]);
    expect((await registerAttempt(db, "b@example.com", "1.1.1.1")).allowed).toBe(true);
    expect((await registerAttempt(db, "a@example.com", "2.2.2.2")).allowed).toBe(true);
  });

  it("holds when guesses arrive at the same time", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => registerAttempt(db, "a@example.com", "1.1.1.1")));
    expect(results.filter((r) => r.allowed).length).toBeLessThanOrEqual(5);
  });

  it("starts again after a successful login", async () => {
    for (let i = 0; i < 5; i++) await registerAttempt(db, "a@example.com", "1.1.1.1");
    await clearAttempts(db, "a@example.com", "1.1.1.1");
    expect((await registerAttempt(db, "a@example.com", "1.1.1.1")).allowed).toBe(true);
  });
});
