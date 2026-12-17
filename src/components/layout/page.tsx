import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";

export function Page({ title, intro, actions, children }: { title: string; intro?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex animate-page flex-col gap-4.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-[28px] leading-tight font-bold">{title}</h1>
          {intro && <p className="text-muted">{intro}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export async function NoAccess() {
  const t = await getTranslations("noAccess");
  return (
    <Page title={t("title")} intro={t("body")}>
      <Link href="/" className={buttonVariants({ className: "self-start" })}>
        {t("home")}
      </Link>
    </Page>
  );
}
