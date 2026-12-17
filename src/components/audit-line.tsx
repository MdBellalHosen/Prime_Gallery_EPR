import { getTranslations } from "next-intl/server";
import type { AuditLog } from "@/generated/prisma/client";
import type messages from "@/messages/en.json";

type ActionKey = keyof typeof messages.auditAction;
type EntityKey = keyof typeof messages.entity;

/** "Rahim · Edited · Staff: Karim" */
export async function AuditLine({ entry }: { entry: Pick<AuditLog, "actorName" | "action" | "entity" | "label"> }) {
  const [ta, te] = await Promise.all([getTranslations("auditAction"), getTranslations("entity")]);
  const entity = te(entry.entity as EntityKey);
  const about = entry.entity === "session" || entry.entity === "trash" ? null : entry.label ? `${entity}: ${entry.label}` : entity;
  return (
    <p>
      <strong className="font-semibold">{entry.actorName}</strong>
      {" · "}
      {ta(entry.action.replace(".", "_") as ActionKey)}
      {about && ` · ${about}`}
    </p>
  );
}
