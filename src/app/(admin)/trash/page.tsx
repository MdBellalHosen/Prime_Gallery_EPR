import { getLocale, getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/format";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { listTrash } from "@/modules/system/trash";
import { TRASH_DAYS } from "@/modules/system/trash-rules";
import { EmptyTrashButton, RestoreButton } from "./trash-buttons";

const DAY = 24 * 60 * 60 * 1000;

export default async function TrashPage() {
  const actor = await requireActor();
  if (!can(actor, "bulk.delete")) return <NoAccess />;
  const [t, te, ts, locale] = await Promise.all([
    getTranslations("trash"),
    getTranslations("entity"),
    getTranslations("skip"),
    getLocale(),
  ]);
  const batches = await db.$transaction((tx) => listTrash(tx, actor));
  const n = (value: number) => formatNumber(value, locale);
  const now = new Date().getTime();

  return (
    <Page
      title={t("title")}
      intro={t("intro", { days: n(TRASH_DAYS) })}
      actions={actor.isAdmin && batches.length > 0 && <EmptyTrashButton />}
    >
      {!batches.length && (
        <Card>
          <p className="py-8 text-center text-muted">{t("empty")}</p>
        </Card>
      )}
      {batches.map((batch) => {
        const left = Math.max(0, Math.ceil(TRASH_DAYS - (now - batch.at.getTime()) / DAY));
        const free = batch.rows.filter((r) => !r.blocked).length;
        return (
          <Card key={batch.id}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="mr-auto">
                <h2 className="text-lg leading-tight font-bold">{te(batch.entity)}</h2>
                <p className="text-muted">
                  {t("deletedBy", { name: batch.actorName, date: formatDateTime(batch.at, locale) })}
                  {" · "}
                  {t("daysLeft", { days: n(left) })}
                </p>
              </div>
              {free > 1 && <RestoreButton batchId={batch.id} label={t("restoreAll", { count: n(free) })} />}
            </div>
            <ul className="-mb-2">
              {batch.rows.map((row) => (
                <li key={row.id} className="flex min-h-15 items-center gap-3 border-t border-line py-2">
                  <span className="mr-auto font-semibold">{row.label}</span>
                  {row.blocked ? (
                    <span className="text-muted">{ts(row.blocked)}</span>
                  ) : (
                    <RestoreButton
                      batchId={batch.id}
                      rowId={row.id}
                      label={t("restore")}
                      name={t("restoreName", { name: row.label })}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </Page>
  );
}
