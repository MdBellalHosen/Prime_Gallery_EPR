import "dotenv/config";
import { db } from "@/lib/db";
import { removePhotoFiles } from "@/modules/catalog/photo-files";
import { purgeTrash } from "@/modules/system/trash";
import { TRASH_DAYS } from "@/modules/system/trash-rules";

// Run once a day. Removes what has been in Trash longer than 30 days.
const before = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000);
const { count, files } = await db.$transaction(async (tx) => {
  const gone = await purgeTrash(tx, before);
  if (gone.count) await tx.auditLog.create({ data: { actorName: "trash:purge", action: "trash.empty", entity: "trash", after: { count: gone.count } } });
  return gone;
});
await removePhotoFiles(files);
console.log(`Removed ${count} old rows from Trash.`);
await db.$disconnect();
