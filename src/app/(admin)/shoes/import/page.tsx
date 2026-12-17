import { Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  const actor = await requireActor();
  if (!can(actor, "products.manage") || !can(actor, "inventory.manage")) return <NoAccess />;
  const t = await getTranslations("import");
  return (
    <Page title={t("title")} intro={t("intro")}>
      <Card title={t("step1")} intro={t("step1Why")}>
        <a href="/shoes/export?template" download className={buttonVariants({ className: "self-start" })}>
          <Download size={19} aria-hidden />
          {t("template")}
        </a>
      </Card>
      <ImportForm />
    </Page>
  );
}
