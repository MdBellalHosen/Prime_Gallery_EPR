import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { RoleForm } from "../role-form";

export default async function NewRolePage() {
  const actor = await requireActor();
  if (!can(actor, "roles.manage")) return <NoAccess />;
  const t = await getTranslations("roles");
  return (
    <Page title={t("add")}>
      <RoleForm
        role={{ id: null, nameEn: "", nameBn: "", maxDiscount: 5, permissions: [] }}
        grantable={actor.isAdmin ? null : [...actor.permissions]}
        locked={false}
      />
    </Page>
  );
}
