import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { ALL_PERMISSIONS, can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { roleWhere } from "@/modules/system/trash";

export default async function RolesPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "roles.manage")) return <NoAccess />;
  const [t, tl, locale, search] = await Promise.all([
    getTranslations("roles"),
    getTranslations("list"),
    getLocale(),
    readSearch(searchParams),
  ]);
  const where = roleWhere(search.q);
  const total = await db.role.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const roles = await db.role.findMany({
    where,
    include: { _count: { select: { permissions: true, users: { where: { deletedAt: null } } } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip,
    take,
  });
  const n = (value: number) => formatNumber(value, locale);

  return (
    <Page
      title={t("title")}
      actions={
        <Link href="/roles/new" className={buttonVariants({ variant: "primary" })}>
          <Plus size={20} aria-hidden />
          {t("add")}
        </Link>
      }
    >
      <DataList
        entity="role"
        bulk={can(actor, "bulk.delete")}
        q={search.q}
        total={total}
        page={page}
        pages={pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("name"), t("permissions"), t("people")]}
        rows={roles.map((r) => ({
          id: r.id,
          name: (locale === "bn" && r.nameBn) || r.nameEn,
          cells: [
            (locale === "bn" && r.nameBn) || r.nameEn,
            r.isAdmin ? t("all") : t("countOf", { count: n(r._count.permissions), total: n(ALL_PERMISSIONS.length) }),
            n(r._count.users),
          ],
          action: (
            <Link
              href={`/roles/${r.id}`}
              aria-label={tl("editName", { name: r.nameEn })}
              className={buttonVariants()}
            >
              {tl("edit")}
            </Link>
          ),
        }))}
      />
    </Page>
  );
}
