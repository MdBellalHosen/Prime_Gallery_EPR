"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ErrorKey, Result } from "@/modules/system/result";
import type { Plan, Scope, TrashEntity } from "@/modules/system/trash-rules";
import { previewDelete, restoreTrash } from "@/modules/system/trash.actions";
import { DeleteDialog } from "./delete-dialog";

export type ListRow = { id: string; name: string; cells: ReactNode[]; action?: ReactNode };

type Props = {
  entity: TrashEntity;
  columns: string[];
  rows: ListRow[];
  total: number;
  page: number;
  pages: number;
  q: string;
  searchLabel: string;
  emptyText: string;
  /** Shows the checkboxes, "Delete selected" and "Delete all". */
  bulk: boolean;
  /** False hides every delete button, for records only the Admin may delete. */
  canDelete?: boolean;
  /** Title of the last column, when its button does something other than edit. */
  actionLabel?: string;
};

type Pending = { scope: Scope; plan: Plan; typeWord: boolean };

const UNDO_MS = 10_000;

/** The one list used everywhere: search, pages, select, Delete selected, Delete all, Undo (PRD 6.17). */
export function DataList({ entity, columns, rows, total, page, pages, q, searchLabel, emptyText, bulk, canDelete = true, actionLabel }: Props) {
  const t = useTranslations("list");
  const td = useTranslations("delete");
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const router = useRouter();
  const path = usePathname();
  const [busy, start] = useTransition();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<{ batchId: string | null; count: number } | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);

  // A row that left the page is no longer selected.
  const selected = rows.filter((r) => picked.has(r.id)).map((r) => r.id);
  const allPicked = rows.length > 0 && selected.length === rows.length;

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  function run<T>(work: () => Promise<Result<T>>, done: (result: T) => void) {
    setError(null);
    start(async () => {
      try {
        const result = await work();
        if (result.ok) done(result);
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  function ask(scope: Scope) {
    setNotice(null);
    run(() => previewDelete(entity, scope), ({ plan, typeWord }) => setDialog({ scope, plan, typeWord }));
  }

  const url = (next: { q?: string; page?: number }) => {
    const params = new URLSearchParams();
    const query = next.q ?? q;
    if (query) params.set("q", query);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    return params.size ? `${path}?${params}` : path;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <form
          key={q}
          role="search"
          className="flex flex-[1_1_280px] gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const query = String(new FormData(e.currentTarget).get("q")).trim();
            setPicked(new Set());
            router.push(url({ q: query }));
          }}
        >
          <input
            type="search"
            name="q"
            defaultValue={q}
            aria-label={searchLabel}
            placeholder={searchLabel}
            className="min-h-11 w-full rounded-control border border-input bg-surface px-3 placeholder:text-muted"
          />
          <Button type="submit" size="icon" aria-label={t("search")} className="shrink-0">
            <Search size={20} aria-hidden />
          </Button>
          {q && (
            <Link href={path} aria-label={t("clear")} className={buttonVariants({ size: "icon", className: "shrink-0" })}>
              <X size={20} aria-hidden />
            </Link>
          )}
        </form>
        <p className="px-1 text-muted tabular-nums">{t(q ? "matching" : "total", { count: n(total) })}</p>
        {bulk && (
          <div className="flex flex-wrap gap-3">
            <Button variant="danger" disabled={busy || !selected.length} onClick={() => ask({ ids: selected })}>
              {selected.length ? t("deleteSelectedCount", { count: n(selected.length) }) : t("deleteSelected")}
            </Button>
            <Button variant="danger" disabled={busy || !total} onClick={() => ask({ all: true, q })}>
              {q ? t("deleteMatching", { count: n(total) }) : t("deleteAll")}
            </Button>
          </div>
        )}
      </div>

      <ErrorAlert error={error} />
      <div role="status" className="empty:hidden">
        {notice && (
          <div className="flex min-h-14 animate-page flex-wrap items-center gap-3 rounded-lg bg-primary py-1.5 pr-2 pl-5 font-semibold text-on-primary">
            <span className="mr-auto">{td(notice.batchId ? "moved" : "undone", { count: n(notice.count) })}</span>
            {notice.batchId && (
              <Button
                disabled={busy}
                className="border-current hover:bg-transparent hover:underline"
                onClick={() =>
                  run(() => restoreTrash(notice.batchId!), ({ count }) => setNotice({ batchId: null, count }))
                }
              >
                {td("undo")}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-card bg-surface">
        {rows.length ? (
          <table className="w-full min-w-max border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-muted [&>th]:border-b [&>th]:border-line [&>th]:px-3 [&>th]:py-3 [&>th]:font-medium [&>th:first-child]:pl-5 [&>th:last-child]:pr-5">
                {bulk && (
                  <th scope="col" className="w-px">
                    <input
                      type="checkbox"
                      aria-label={t("selectAll")}
                      className="block"
                      checked={allPicked}
                      ref={(el) => {
                        if (el) el.indeterminate = selected.length > 0 && !allPicked;
                      }}
                      onChange={() => setPicked(new Set(allPicked ? [] : rows.map((r) => r.id)))}
                    />
                  </th>
                )}
                {columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
                <th scope="col" className="text-right">
                  {actionLabel ?? t(canDelete ? "action" : "edit")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className={cn(
                    "[&>*]:border-b [&>*]:border-line [&>*]:px-3 [&>*]:py-3 [&>*:first-child]:pl-5 [&>*:last-child]:pr-5 last:[&>*]:border-b-0",
                    picked.has(row.id) && "bg-surface-2",
                  )}
                >
                  {bulk && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={t("select", { name: row.name })}
                        className="block"
                        checked={picked.has(row.id)}
                        onChange={() => {
                          const next = new Set(picked);
                          if (!next.delete(row.id)) next.add(row.id);
                          setPicked(next);
                        }}
                      />
                    </td>
                  )}
                  {row.cells.map((cell, i) =>
                    i ? (
                      <td key={i}>{cell}</td>
                    ) : (
                      <th key={i} scope="row" className="text-left font-semibold">
                        {cell}
                      </th>
                    ),
                  )}
                  <td>
                    <div className="flex justify-end gap-2">
                      {row.action}
                      {canDelete && (
                        <Button
                          variant="danger"
                          disabled={busy}
                          aria-label={t("deleteName", { name: row.name })}
                          onClick={() => ask({ ids: [row.id] })}
                        >
                          {t("delete")}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-6 py-12 text-center text-muted">{q ? t("noMatch", { q }) : emptyText}</p>
        )}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-3">
          <PageLink href={page > 1 ? url({ page: page - 1 }) : null} label={t("previous")}>
            <ChevronLeft size={20} aria-hidden />
          </PageLink>
          <span className="tabular-nums">{t("page", { page: n(page), pages: n(pages) })}</span>
          <PageLink href={page < pages ? url({ page: page + 1 }) : null} label={t("next")}>
            <ChevronRight size={20} aria-hidden />
          </PageLink>
        </div>
      )}

      {dialog && (
        <DeleteDialog
          entity={entity}
          {...dialog}
          onClose={() => setDialog(null)}
          onDeleted={(result) => {
            setDialog(null);
            setPicked(new Set());
            setNotice(result);
          }}
        />
      )}
    </div>
  );
}

function PageLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (!href)
    return (
      <Button size="icon" disabled aria-label={label}>
        {children}
      </Button>
    );
  return (
    <Link href={href} aria-label={label} className={buttonVariants({ size: "icon" })}>
      {children}
    </Link>
  );
}
