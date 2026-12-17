import { Check, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { AuditLine } from "@/components/audit-line";
import { Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDateTime, TIME_ZONE } from "@/lib/format";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";

function partOfDay() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE }).format(new Date()),
  );
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

export default async function DashboardPage() {
  const actor = await requireActor();
  const [t, locale] = await Promise.all([getTranslations("dashboard"), getLocale()]);
  const seesAudit = can(actor, "audit.view");
  const [shop, staff, roleEdits, recent] = await Promise.all([
    getShop(),
    db.user.count({ where: { deletedAt: null } }),
    db.auditLog.count({ where: { entity: "role", action: { in: ["create", "update"] } } }),
    seesAudit ? db.auditLog.findMany({ orderBy: { id: "desc" }, take: 8 }) : [],
  ]);

  const steps = [
    { key: "stepShop", href: "/settings", done: Boolean(shop.address && shop.phone), show: can(actor, "settings.manage") },
    { key: "stepStaff", href: "/staff", done: staff > 1, show: can(actor, "users.manage") },
    { key: "stepRoles", href: "/roles", done: roleEdits > 0, show: can(actor, "roles.manage") },
    { key: "stepPin", href: "/account", done: actor.hasPin, show: can(actor, "discount.approve") },
  ] as const;
  const shown = steps.filter((s) => s.show);

  return (
    <Page title={t(partOfDay(), { name: actor.name })}>
      {!shown.length && !seesAudit && (
        <Card>
          <p>{t("noAccess")}</p>
        </Card>
      )}
      <div className="grid items-start gap-4.5 lg:grid-cols-2">
        {shown.length > 0 && (
          <Card title={t("setup")} intro={shown.every((s) => s.done) ? t("setupDone") : undefined}>
            <ol className="-mt-1">
              {shown.map((step, i) => (
                <li key={step.key} className="flex items-center gap-4 border-t border-line py-4 first:border-t-0">
                  <span
                    className={`grid size-11 shrink-0 place-items-center rounded-box text-lg font-bold tabular-nums ${step.done ? "bg-surface-2 text-success" : "bg-box"}`}
                  >
                    {step.done ? <Check size={22} role="img" aria-label={t("done")} /> : new Intl.NumberFormat(locale).format(i + 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t(step.key)}</p>
                    <p className="text-sm text-muted">{t(`${step.key}Why`)}</p>
                  </div>
                  <Link href={step.href} className={buttonVariants({ className: "shrink-0 px-3" })} aria-label={`${t("open")}: ${t(step.key)}`}>
                    <span className="max-sm:hidden">{t("open")}</span>
                    <ChevronRight size={18} aria-hidden />
                  </Link>
                </li>
              ))}
            </ol>
          </Card>
        )}
        {seesAudit && (
          <Card title={t("recent")}>
            <ul className="-mt-1">
              {recent.map((entry) => (
                <li key={entry.id} className="border-t border-line py-2.5 first:border-t-0">
                  <AuditLine entry={entry} />
                  <p className="text-sm text-muted">{formatDateTime(entry.at, locale)}</p>
                </li>
              ))}
            </ul>
            <Link href="/audit" className={buttonVariants({ className: "self-start" })}>
              {t("allActivity")}
            </Link>
          </Card>
        )}
      </div>
    </Page>
  );
}
