import { getTranslations } from "next-intl/server";
import { Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { LanguageSwitch, ThemeSwitch } from "@/components/layout/switches";
import { requireActor } from "@/modules/access/session";
import { can } from "@/modules/access/permissions";
import { PasswordForm } from "./password-form";
import { PinForm } from "./pin-form";

export default async function AccountPage() {
  const actor = await requireActor();
  const [t, tl] = await Promise.all([getTranslations("account"), getTranslations("look")]);
  return (
    <Page title={t("title")} intro={`${actor.name}, ${actor.email}`}>
      <div className="grid items-start gap-4.5 lg:grid-cols-2">
        <Card title={tl("language")} intro={t("lookIntro")}>
          <LanguageSwitch />
          <p className="text-muted">{t("languageNote")}</p>
          <h2 className="text-xl font-bold">{tl("appearance")}</h2>
          <ThemeSwitch withSystem />
        </Card>
        <Card title={t("changePassword")} intro={t("otherLogins")}>
          <PasswordForm />
        </Card>
        {(can(actor, "discount.approve") || can(actor, "price.belowMinimum")) && (
          <Card title={t("pin")} intro={t("pinIntro")}>
            <PinForm hasPin={actor.hasPin} />
          </Card>
        )}
      </div>
    </Page>
  );
}
