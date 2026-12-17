import "dotenv/config";
import { db } from "@/lib/db";
import { purgeTrash } from "@/modules/system/trash";
import { TRASH_DAYS } from "@/modules/system/trash-rules";

// Run once a day. Removes what has been in Trash longer than 30 days.
const before = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000);
const count = await db.$transaction(async (tx) => {
  const n = await purgeTrash(tx, before);
  if (n) await tx.auditLog.create({ data: { actorName: "trash:purge", action: "trash.empty", entity: "trash", after: { count: n } } });
  return n;
});
console.log(`Removed ${count} old rows from Trash.`);
await db.$disconnect();
