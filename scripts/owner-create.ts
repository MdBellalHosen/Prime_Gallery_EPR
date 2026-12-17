import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/format";
import { seedBase } from "../prisma/seed-base";

// OWNER_NAME, OWNER_EMAIL, OWNER_PHONE and OWNER_PASSWORD can replace the questions.
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });

async function ask(question: string, env: string, secret = false) {
  const given = process.env[env];
  if (given !== undefined) return given.trim();
  process.stdout.write(question);
  hidden = secret;
  const answer = await rl.question("");
  hidden = false;
  if (secret) process.stdout.write("\n");
  return secret ? answer : answer.trim();
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

const name = await ask("Name: ", "OWNER_NAME");
if (!name) stop("Name is required.");
const email = (await ask("Email: ", "OWNER_EMAIL")).toLowerCase();
if (!z.email().safeParse(email).success) stop("This email address is not correct.");
const phoneText = await ask("Mobile (optional): ", "OWNER_PHONE");
const phone = phoneText ? normalizePhone(phoneText) : null;
if (phoneText && !phone) stop("This mobile number is not correct. Example: 01712345678");
const password = await ask("Password (10 characters or more): ", "OWNER_PASSWORD", true);
if (password.length < 10 || password.length > 128) stop("The password must have 10 to 128 characters.");
if (process.env.OWNER_PASSWORD === undefined && password !== (await ask("Password again: ", "OWNER_PASSWORD_AGAIN", true)))
  stop("The two passwords are different.");
rl.close();

await seedBase(db);
if (await db.user.findFirst({ where: { OR: [{ email }, ...(phone ? [{ phone }] : [])] } }))
  stop("This email or mobile number is already used.");
const role = await db.role.findFirstOrThrow({ where: { isAdmin: true } });
const hash = await hashPassword(password);
await db.$transaction(async (tx) => {
  const user = await tx.user.create({ data: { name, email, phone, roleId: role.id } });
  await tx.account.create({ data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash } });
  await tx.auditLog.create({
    data: { actorName: "owner:create", action: "create", entity: "user", entityId: user.id, label: name },
  });
});
console.log(`Owner account created for ${email}. You can log in now.`);
await db.$disconnect();
