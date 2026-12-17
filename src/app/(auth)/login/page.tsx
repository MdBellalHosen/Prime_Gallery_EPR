import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/nav";
import { ShoeShelf } from "@/components/layout/shoe-shelf";
import { LanguageSwitch, ThemeSwitch } from "@/components/layout/switches";
import { getActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getActor()) redirect("/");
  const [t, locale, shop] = await Promise.all([getTranslations("login"), getLocale(), getShop()]);
  const shopName = (locale === "bn" && shop.nameBn) || shop.nameEn;
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
      <div className="flex flex-col justify-between gap-8 bg-stage p-6 sm:p-10 lg:p-14">
        <p className="flex items-center gap-3 text-2xl font-bold lg:text-3xl">
          <Logo width={52} />
          {shopName}
        </p>
        <ShoeShelf />
      </div>
      <main className="flex flex-col gap-10 bg-surface p-6 sm:p-10 lg:p-14">
        <div className="flex flex-wrap gap-3 lg:justify-end">
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
        <div className="m-auto flex w-full max-w-sm flex-col gap-6">
          <div>
            <h1 className="text-[40px] leading-tight font-bold">{t("title")}</h1>
            <p className="text-muted">{t("intro")}</p>
          </div>
          <LoginForm />
          <p className="text-muted">{t("forgot")}</p>
        </div>
      </main>
    </div>
  );
}
