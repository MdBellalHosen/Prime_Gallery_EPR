import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { db } from "@/lib/db";
import { can, covers } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { RoleForm } from "../role-form";

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "roles.manage")) return <NoAccess />;
  const { id } = await params;
  const role = await db.role.findUnique({ where: { id, deletedAt: null }, include: { permissions: true } });
  if (!role) notFound();
  const [t, locale] = await Promise.all([getTranslations("roles"), getLocale()]);
  const permissions = role.permissions.map((p) => p.permission);
  // The Admin role is shown but locked. Someone with less access may not open a stronger role.
  if (!role.isAdmin && !covers(actor, { isAdmin: false, permissions })) return <NoAccess />;
  return (
    <Page title={t("editTitle", { name: (locale === "bn" && role.nameBn) || role.nameEn })}>
      <RoleForm
        role={{ id, nameEn: role.nameEn, nameBn: role.nameBn ?? "", maxDiscount: role.maxDiscount, permissions }}
        grantable={actor.isAdmin ? null : [...actor.permissions]}
        locked={role.isAdmin}
      />
    </Page>
  );
}
