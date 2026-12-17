import { getLocale, getTranslations } from "next-intl/server";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { db } from "@/lib/db";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can, covers } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { userWhere } from "@/modules/access/trash";
import { StaffButton, type RoleOption } from "./staff-dialog";

export default async function StaffPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "users.manage")) return <NoAccess />;
  const [t, locale, search] = await Promise.all([getTranslations("staff"), getLocale(), readSearch(searchParams)]);
  const where = userWhere(search.q);
  const total = await db.user.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const [users, roles] = await Promise.all([
    db.user.findMany({ where, include: { role: true }, orderBy: [{ name: "asc" }, { id: "asc" }], skip, take }),
    db.role.findMany({ where: { deletedAt: null }, include: { permissions: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const roleName = (r: { nameEn: string; nameBn: string | null }) => (locale === "bn" && r.nameBn) || r.nameEn;
  const options: RoleOption[] = roles.map((r) => ({
    id: r.id,
    name: roleName(r),
    allowed: covers(actor, { isAdmin: r.isAdmin, permissions: r.permissions.map((p) => p.permission) }),
  }));

  return (
    <Page title={t("title")} actions={<StaffButton roles={options} />}>
      <DataList
        entity="user"
        bulk={can(actor, "bulk.delete")}
        q={search.q}
        total={total}
        page={page}
        pages={pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("name"), t("email"), t("phone"), t("role"), t("status")]}
        rows={users.map((u) => ({
          id: u.id,
          name: u.name,
          cells: [
            <span key="name">
              {u.name}
              {u.id === actor.id && <span className="ml-2 font-normal text-muted">{t("you")}</span>}
            </span>,
            u.email,
            <span key="phone" className="tabular-nums">
              {u.phone}
            </span>,
            roleName(u.role),
            <span key="status" className={u.active ? "font-medium text-success" : "font-medium text-warning"}>
              {t(u.active ? "active" : "inactive")}
            </span>,
          ],
          action: (
            <StaffButton
              roles={options}
              staff={{
                id: u.id,
                name: u.name,
                email: u.email,
                phone: u.phone ?? "",
                roleId: u.roleId,
                active: u.active,
                self: u.id === actor.id,
              }}
            />
          ),
        }))}
      />
    </Page>
  );
}
