import Link from "next/link";
import { cn } from "@/lib/utils";

/** Pages that belong together, shown under the title. */
export function Tabs({ label, current, items }: { label: string; current: string; items: { href: string; name: string }[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map(({ href, name }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center border-b-3 px-3 font-semibold whitespace-nowrap text-inherit no-underline",
            href === current ? "border-primary" : "border-transparent text-muted hover:text-text",
          )}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
