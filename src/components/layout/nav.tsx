"use client";

import {
  Banknote,
  Boxes,
  ChartColumn,
  ClipboardList,
  Factory,
  Footprints,
  ListTree,
  ReceiptText,
  ScanBarcode,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = {
  dashboard: { href: "/", icon: ChartColumn },
  pos: { href: "/pos", icon: ScanBarcode },
  sales: { href: "/sales", icon: ReceiptText },
  cash: { href: "/cash", icon: Banknote },
  shoes: { href: "/shoes", icon: Footprints },
  stock: { href: "/stock", icon: Boxes },
  purchases: { href: "/purchases", icon: Truck },
  suppliers: { href: "/suppliers", icon: Factory },
  lists: { href: "/lists", icon: ListTree },
  staff: { href: "/staff", icon: Users },
  roles: { href: "/roles", icon: ShieldCheck },
  trash: { href: "/trash", icon: Trash2 },
  audit: { href: "/audit", icon: ClipboardList },
  settings: { href: "/settings", icon: Settings },
} satisfies Record<string, { href: string; icon: LucideIcon }>;

export type NavKey = keyof typeof ITEMS;

export function Nav({ shopName, items }: { shopName: string; items: NavKey[] }) {
  const t = useTranslations();
  const path = usePathname();
  return (
    <nav
      aria-label={t("app.mainMenu")}
      className="flex shrink-0 print:hidden gap-1 overflow-x-auto bg-nav p-1.5 text-on-nav-muted md:sticky md:top-0 md:h-dvh md:w-26 md:flex-col md:overflow-x-visible md:overflow-y-auto md:px-2.5 md:py-4"
    >
      <div className="hidden flex-col items-center gap-1.5 pb-3.5 text-center leading-tight font-bold text-on-nav md:flex">
        <Logo />
        {shopName}
      </div>
      {items.map((key) => {
        const { href, icon: Icon } = ITEMS[key];
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-15 min-w-14 md:min-h-13 max-md:min-w-max max-md:px-2 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-[13px] leading-tight font-medium text-inherit no-underline transition-colors hover:bg-nav-active hover:text-on-nav md:flex-none",
              active && "bg-nav-active text-on-nav",
            )}
          >
            <Icon size={23} strokeWidth={1.8} aria-hidden />
            {t(`nav.${key}`)}
          </Link>
        );
      })}
    </nav>
  );
}

export function Logo({ width = 44 }: { width?: number }) {
  return (
    <svg width={width} viewBox="0 0 44 34" aria-hidden>
      <rect x="1" y="2" width="42" height="9" rx="2" fill="#f47b20" />
      <rect x="4" y="11" width="36" height="21" fill="#ffffff" />
      <path d="M16 17h12v5H16z" fill="#1d3461" />
    </svg>
  );
}
