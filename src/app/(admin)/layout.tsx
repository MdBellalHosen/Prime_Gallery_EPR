import { CircleUserRound, LogOut } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import type { ReactNode } from "react";
import { Nav, type NavKey } from "@/components/layout/nav";
import { LanguageSwitch, ThemeSwitch } from "@/components/layout/switches";
import { Button, buttonVariants } from "@/components/ui/button";
import { logout } from "@/modules/access/account.actions";
import { can, type Permission } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";

const NAV: [NavKey, Permission | Permission[] | null][] = [
  ["dashboard", null],
  ["pos", "pos.access"],
  ["sales", ["shift.own", "shift.all", "reports.view", "sales.void"]],
  ["cash", ["shift.own", "shift.all"]],
  ["shoes", "products.manage"],
  ["stock", "inventory.manage"],
  ["purchases", ["suppliers.manage", "inventory.manage"]],
  ["suppliers", ["suppliers.manage", "ledgers.manage"]],
  ["lists", "products.manage"],
  ["staff", "users.manage"],
  ["roles", "roles.manage"],
  ["trash", "bulk.delete"],
  ["audit", "audit.view"],
  ["settings", "settings.manage"],
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  const [t, locale, shop] = await Promise.all([getTranslations(), getLocale(), getShop()]);
  const items = NAV.filter(([, permission]) => !permission || [permission].flat().some((p) => can(actor, p))).map(([key]) => key);
  const roleName = (locale === "bn" && actor.role.nameBn) || actor.role.nameEn;
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#content"
        className="sr-only z-50 bg-surface p-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t("app.skip")}
      </a>
      <Nav shopName={(locale === "bn" && shop.nameBn) || shop.nameEn} items={items} />
      <div className="flex min-w-0 flex-1 flex-col gap-5 p-4 md:px-6 md:py-5">
        <header className="flex print:hidden flex-wrap items-center justify-end gap-1 sm:gap-3">
          <LanguageSwitch />
          <ThemeSwitch />
          <Link
            href="/account"
            aria-label={t("account.open")}
            className={buttonVariants({ variant: "ghost", className: "gap-2.5 px-2" })}
          >
            <CircleUserRound size={24} strokeWidth={1.8} aria-hidden />
            <span className="max-w-40 text-left leading-tight max-sm:sr-only">
              <span className="block truncate">{actor.name}</span>
              <span className="block truncate text-sm font-normal text-muted">{roleName}</span>
            </span>
          </Link>
          <form action={logout}>
            <Button type="submit" variant="ghost" size="icon" aria-label={t("account.logout")} title={t("account.logout")}>
              <LogOut size={20} aria-hidden />
            </Button>
          </form>
        </header>
        <main id="content" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
