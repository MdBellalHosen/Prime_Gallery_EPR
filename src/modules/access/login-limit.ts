import type { Tx } from "@/lib/db";

const WINDOW_MS = 15 * 60 * 1000;
const PER_ACCOUNT_AND_IP = 5;
const PER_ACCOUNT = 20;
const PER_IP = 50;

type Db = Pick<Tx, "loginAttempt">;

/** Records this try first, then counts. Parallel guesses therefore cannot slip past the limit. */
export async function registerAttempt(db: Db, identifier: string, ip: string) {
  await db.loginAttempt.create({ data: { identifier, ip } });
  const at = { gte: new Date(Date.now() - WINDOW_MS) };
  const [both, account, address] = await Promise.all([
    db.loginAttempt.count({ where: { identifier, ip, at } }),
    db.loginAttempt.count({ where: { identifier, at } }),
    db.loginAttempt.count({ where: { ip, at } }),
  ]);
  return { allowed: both <= PER_ACCOUNT_AND_IP && account <= PER_ACCOUNT && address <= PER_IP };
}

export async function clearAttempts(db: Db, identifier: string, ip: string) {
  await db.loginAttempt.deleteMany({
    where: { OR: [{ identifier, ip }, { at: { lt: new Date(Date.now() - WINDOW_MS) } }] },
  });
}
