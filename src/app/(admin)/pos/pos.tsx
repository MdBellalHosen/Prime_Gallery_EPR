"use client";

import { Banknote, Minus, PauseCircle, Percent, Plus, Printer, SlidersHorizontal, Trash2, UserRound, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useReceiptPrinter } from "@/components/receipt";
import { shapeFor, ShoePicture } from "@/components/shoe-art";
import { Button, buttonVariants } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { fromPoisha } from "@/lib/poisha";
import { cn } from "@/lib/utils";
import { GENDERS } from "@/modules/catalog/list-kinds";
import type { PosShoe } from "@/modules/selling/find";
import { sumCart, type Discount, type Need } from "@/modules/selling/math";
import {
  checkCart,
  countPrint,
  dropHeld,
  getPair,
  hold,
  lastReceipt,
  recall,
  searchShoes,
  sell,
  type CartInput,
  type SaleInput,
  type SellFailure,
} from "@/modules/selling/pos.actions";
import { NO_FILTERS, readQuery, type Filters } from "@/modules/selling/query";
import type { ReceiptData } from "@/modules/selling/receipt";
import type { ErrorKey } from "@/modules/system/result";
import { beep } from "./beep";
import { ApprovalDialog, CustomerDialog, DiscountDialog, HeldDialog } from "./dialogs";
import { PaymentDialog, SoldDialog } from "./payment-dialog";
import { emptyBill, keepBill, readBill } from "./saved-bill";
import { SizeShelf } from "./size-shelf";
import type { Line, OpenBill, PosSetup } from "./types";

type Window =
  | { kind: "customer" | "held" }
  | { kind: "discount"; line: number | null }
  | { kind: "approval"; needs: Need[] }
  | { kind: "payment" }
  | { kind: "sold"; receipt: ReceiptData };
type Approval = { userId: string; pin: string } | null;
type Problem = { text: string; bad: boolean } | null;
type Shown = { shoe: PosShoe; colourId: string; size: string | null };

export default function Pos({ setup, first }: { setup: PosSetup; first: PosShoe[] }) {
  const t = useTranslations("pos");
  const te = useTranslations("errors");
  const tg = useTranslations("gender");
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const money = (amount: number) => formatMoney(fromPoisha(amount), locale);

  const [bill, setBillState] = useState<OpenBill>(() => readBill(setup.actorId));
  const [shoes, setShoes] = useState(first);
  const [shown, setShown] = useState<Shown | null>(null);
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [open, setOpen] = useState<Window | null>(null);
  const [approval, setApproval] = useState<Approval>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [heldError, setHeldError] = useState<ErrorKey | null>(null);
  const [flash, setFlash] = useState({ variantId: "", at: 0 });
  const [busy, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  const printer = useReceiptPrinter(setup.shop);

  // Always the newest bill, also for two scans that come faster than the screen is drawn.
  const now = useRef(bill);
  const setBill = useCallback(
    (change: (b: OpenBill) => OpenBill) => {
      now.current = change(now.current);
      keepBill(setup.actorId, now.current);
      setBillState(now.current);
      // A changed bill needs a new approval.
      setApproval(null);
    },
    [setup.actorId],
  );

  const cart = {
    lines: bill.lines.map((l) => ({ price: l.pair.price, pairs: l.pairs, discount: l.discount })),
    discount: bill.discount,
    vat: setup.vat,
  };
  const sum = sumCart(cart);
  const lineName = (l: Line) => `${nameOf(l.pair, locale)}, ${nameOf({ nameEn: l.pair.colourEn, nameBn: l.pair.colourBn }, locale)} ${l.pair.size}`;
  const filterCount = Object.entries(filters).filter(([key, value]) => key !== "category" && value).length;

  // ---------- Finding ----------

  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const load = useCallback(async (text: string, f: Filters) => {
    // A search that still waits for the typing to stop would bring back older filters.
    clearTimeout(timer.current);
    const ticket = ++latest.current;
    const result = await searchShoes(text, f);
    if (ticket !== latest.current) return null;
    if (result.ok) setShoes(result.shoes);
    return result.ok ? result.shoes : null;
  }, []);

  function type(text: string) {
    setQ(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(text, filters).catch(() => setProblem({ text: te("network"), bad: true })), 220);
  }
  function filter(next: Filters) {
    setFilters(next);
    void load(q, next).catch(() => setProblem({ text: te("network"), bad: true }));
  }

  function show(shoe: PosShoe, size: string | null) {
    // Opens the colour that has this size, if there is one.
    const colour = (size && shoe.colours.find((c) => c.cells.some((x) => x.size === size && x.pairs > 0))) || shoe.colours[0];
    setShown({ shoe, colourId: colour?.id ?? "", size });
  }

  /** Fresh stock replaces the old numbers everywhere on the screen. */
  const refreshShoe = useCallback((shoe: PosShoe) => {
    setShoes((all) => all.map((s) => (s.id === shoe.id ? shoe : s)));
    setShown((s) => (s?.shoe.id === shoe.id ? { ...s, shoe } : s));
  }, []);

  // ---------- The bill ----------

  // One after the other, so two fast scans of the last pair cannot both pass.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  function add(find: { id: string } | { code: string }, belowZero = false) {
    const work = async () => {
      setProblem(null);
      const result = await getPair(find);
      if (!result.ok) {
        beep(false);
        if ("code" in find && result.error === "codeUnknown") return false;
        setProblem({ text: te(result.error), bad: true });
        return true;
      }
      const { pair, shoe } = result;
      refreshShoe(shoe);
      const old = now.current.lines.find((l) => l.pair.variantId === pair.variantId);
      const wanted = (old?.pairs ?? 0) + 1;
      const name = `${nameOf(pair, locale)} ${pair.size}`;
      if ("code" in find) {
        const colour = shoe.colours.find((c) => c.cells.some((x) => x.variantId === pair.variantId))!;
        setShown({ shoe, colourId: colour.id, size: pair.size });
      }
      if (wanted > pair.pairs && !belowZero && !old?.belowZero) {
        beep(false);
        setProblem({ text: pair.pairs > 0 ? t("noMore", { name, pairs: pair.pairs }) : t("soldNow", { name }), bad: true });
        return true;
      }
      setBill((b) => ({
        ...b,
        lines: old
          ? b.lines.map((l) => (l === old ? { ...l, pair, pairs: wanted, belowZero: l.belowZero || belowZero } : l))
          : [...b.lines, { pair, pairs: 1, discount: null, belowZero }],
      }));
      beep(true);
      setFlash({ variantId: pair.variantId, at: Date.now() });
      return true;
    };
    const next = queue.current.then(work, work).catch(() => {
      setProblem({ text: te("network"), bad: true });
      return true;
    });
    queue.current = next;
    return next;
  }

  async function enter() {
    const text = q.trim();
    if (!text) return;
    clearTimeout(timer.current);
    // A scanner types the code and presses Enter.
    if (await add({ code: text })) {
      setQ("");
      void load("", filters).catch(() => {});
      return;
    }
    try {
      const found = await load(text, filters);
      if (found?.length) show(found[0], readQuery(text).size);
      else setProblem({ text: t("nothing"), bad: true });
    } catch {
      setProblem({ text: te("network"), bad: true });
    }
  }

  const setPairs = (at: number, pairs: number) =>
    setBill((b) => ({ ...b, lines: pairs > 0 ? b.lines.map((l, i) => (i === at ? { ...l, pairs } : l)) : b.lines.filter((_, i) => i !== at) }));

  const cartInput = (): CartInput => ({
    lines: now.current.lines.map((l) => ({ variantId: l.pair.variantId, pairs: l.pairs, discount: l.discount, belowZero: l.belowZero })),
    discount: now.current.discount,
    customerId: now.current.customer?.id ?? null,
    salespersonId: now.current.salespersonId,
    note: now.current.note.trim() || null,
  });

  /** Says what went wrong and gets the newest prices and stock, so the cashier can go on at once. */
  const recover = useCallback(
    async (failure: SellFailure) => {
      beep(false);
      const line = now.current.lines.find((l) => l.pair.variantId === failure.variantId);
      setProblem({ text: line ? `${nameOf(line.pair, locale)} ${line.pair.size}: ${te(failure.error)}` : te(failure.error), bad: true });
      const fresh = await Promise.all(now.current.lines.map((l) => getPair({ id: l.pair.variantId })));
      setBill((b) => ({
        ...b,
        lines: b.lines.map((l) => {
          const found = fresh.find((f) => f.ok && f.pair.variantId === l.pair.variantId);
          return found?.ok ? { ...l, pair: found.pair } : l;
        }),
      }));
      for (const f of fresh) if (f.ok) refreshShoe(f.shoe);
    },
    [locale, refreshShoe, setBill, te],
  );

  // A bill from before a reload may have old prices.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !now.current.lines.length) return;
    restored.current = true;
    Promise.all(now.current.lines.map((l) => getPair({ id: l.pair.variantId }))).then(
      (fresh) =>
        setBill((b) => ({
          ...b,
          lines: b.lines.flatMap((l) => {
            const at = fresh.find((f) => f.ok && f.pair.variantId === l.pair.variantId);
            return at?.ok ? [{ ...l, pair: at.pair }] : fresh.some((f) => !f.ok && f.error === "codeUnknown") ? [] : [l];
          }),
        })),
      () => {},
    );
  }, [setBill]);

  function beginPayment() {
    if (!bill.lines.length || busy) return;
    if (!setup.takesMoney) return setProblem({ text: t("cannotPay"), bad: false });
    if (!setup.drawerOpen) return setProblem({ text: t("noShift"), bad: true });
    setProblem(null);
    start(async () => {
      try {
        const result = await checkCart(cartInput());
        if (!result.ok) await recover(result);
        else if (result.total !== sumCart({ ...cart, lines: now.current.lines.map((l) => ({ price: l.pair.price, pairs: l.pairs, discount: l.discount })) }).total)
          await recover({ ok: false, error: "priceChanged" });
        else if (result.needs.length && !approval) setOpen({ kind: "approval", needs: result.needs });
        else setOpen({ kind: "payment" });
      } catch {
        setProblem({ text: te("network"), bad: true });
      }
    });
  }

  function newBill() {
    setBill(() => emptyBill());
    setProblem(null);
    setShown(null);
    setQ("");
    void load("", filters).catch(() => {});
  }

  function print(receipt: ReceiptData, duplicate: boolean) {
    printer.print(receipt, duplicate);
    void countPrint(receipt.id).catch(() => {});
  }

  function sold(receipt: ReceiptData) {
    beep(true);
    newBill();
    setOpen({ kind: "sold", receipt });
    if (setup.autoPrint) print(receipt, false);
  }

  function holdNow() {
    if (!bill.lines.length || busy) return;
    start(async () => {
      try {
        const result = await hold(cartInput());
        if (result.ok) newBill();
        else await recover(result);
      } catch {
        setProblem({ text: te("network"), bad: true });
      }
    });
  }

  function openHeld(id: string) {
    setHeldError(null);
    start(async () => {
      try {
        const result = await recall(id);
        if (!result.ok) return setHeldError(result.error);
        const { lines, discount, customer, salespersonId, note, gone } = result.bill;
        setBill(() => ({
          ...emptyBill(),
          lines: lines.map(({ pair, pairs, discount: d, belowZero }) => ({ pair, pairs, discount: d, belowZero })),
          discount,
          customer,
          salespersonId,
          note: note ?? "",
        }));
        setOpen(null);
        setProblem(gone ? { text: t("gone", { count: gone }), bad: true } : null);
      } catch {
        setHeldError("network");
      }
    });
  }

  function reprint() {
    start(async () => {
      const result = await lastReceipt().catch(() => ({ ok: false as const, error: "network" as const }));
      if (result.ok) print(result.receipt, result.receipt.prints > 0);
      else setProblem({ text: te(result.error), bad: true });
    });
  }

  const discounted = open?.kind === "discount" && open.line !== null ? bill.lines[open.line] : undefined;
  function saveDiscount(line: number | null, discount: Discount | null) {
    setBill((b) => (line === null ? { ...b, discount } : { ...b, lines: b.lines.map((l, i) => (i === line ? { ...l, discount } : l)) }));
    closeWindow();
  }

  function closeWindow() {
    setOpen(null);
    setTimeout(() => search.current?.focus(), 0);
  }

  // ---------- Keys, PRD 6.2 ----------

  const keys = useRef<Record<string, () => void>>({});
  useEffect(() => {
    keys.current = {
      F1: () => search.current?.focus(),
      F2: holdNow,
      F3: () => setOpen({ kind: "customer" }),
      F4: beginPayment,
      F6: () => bill.lines.length && setup.discounts && setOpen({ kind: "discount", line: null }),
      F9: reprint,
    };
  });
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const action = keys.current[e.key];
      if (!action || e.ctrlKey || e.altKey || e.metaKey) return;
      // The browser's own F1, F3 and F6 would take the cashier away from the bill.
      e.preventDefault();
      if (!document.querySelector('[role="dialog"]')) action();
    };
    addEventListener("keydown", press);
    search.current?.focus();
    return () => removeEventListener("keydown", press);
  }, []);

  const chip = (on: boolean) =>
    cn("min-h-11 rounded-control border px-3.5 font-semibold whitespace-nowrap", on ? "border-primary bg-primary text-on-primary" : "border-input bg-surface hover:bg-surface-2");
  const set = (key: keyof Filters) => (e: { target: { value: string } }) => filter({ ...filters, [key]: e.target.value });
  const options = (list: { id: string; nameEn: string; nameBn: string | null }[]) =>
    list.map((x) => (
      <option key={x.id} value={x.id}>
        {nameOf(x, locale)}
      </option>
    ));

  return (
    <div className="flex flex-col gap-4.5">
      <div className="-mb-1 flex flex-wrap items-center gap-2.5">
        <h1 className="mr-auto text-[28px] leading-tight font-bold">{t("title")}</h1>
        {setup.takesMoney && (
          <Button onClick={reprint} disabled={busy} title={t("duplicateNote")}>
            <Printer size={19} aria-hidden />
            {t("reprint")}
          </Button>
        )}
        <Button onClick={() => setOpen({ kind: "held" })}>
          <PauseCircle size={19} aria-hidden />
          {setup.held.length ? t("heldCount", { count: n(setup.held.length) }) : t("held")}
        </Button>
      </div>
      {setup.takesMoney && !setup.drawerOpen && (
        <div className="flex flex-wrap items-center gap-3 rounded-card border border-warning bg-surface px-5 py-3">
          <p className="mr-auto font-semibold">{t("noShift")}</p>
          {setup.opensDrawer && (
            <Link href="/cash" className={buttonVariants({ variant: "primary" })}>
              <Banknote size={19} aria-hidden />
              {t("openDrawer")}
            </Link>
          )}
        </div>
      )}
      <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_23.5rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap gap-2.5">
            <form
              role="search"
              className="flex-[1_1_300px]"
              onSubmit={(e) => {
                e.preventDefault();
                void enter();
              }}
            >
              <input
                ref={search}
                type="search"
                value={q}
                onChange={(e) => type(e.target.value)}
                aria-label={t("search")}
                placeholder={t("search")}
                autoComplete="off"
                className="min-h-12 w-full rounded-control border border-input bg-surface px-3.5 text-base placeholder:text-muted"
              />
            </form>
            <Button aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)} className="min-h-12 bg-surface">
              <SlidersHorizontal size={18} aria-hidden />
              {filterCount ? t("filtersOn", { count: n(filterCount) }) : t("filters")}
            </Button>
          </div>
          <div role="group" aria-label={t("category")} className="flex gap-2 overflow-x-auto pb-0.5">
            <button type="button" aria-pressed={!filters.category} onClick={() => filter({ ...filters, category: "" })} className={chip(!filters.category)}>
              {t("all")}
            </button>
            {setup.categories.map((c) => {
              const on = filters.category === c.id || c.children.some((x) => x.id === filters.category);
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => filter({ ...filters, category: c.id })} className={chip(on)}>
                  {nameOf(c, locale)}
                </button>
              );
            })}
          </div>
          {filtersOpen && (
            <div className="grid animate-page gap-3.5 rounded-card bg-surface p-4 sm:grid-cols-2 xl:grid-cols-4">
              <SelectField label={t("category")} value={filters.category} onChange={set("category")}>
                <option value="">{t("any")}</option>
                {setup.categories.map((c) => (
                  <optgroup key={c.id} label={nameOf(c, locale)}>
                    {options([c, ...c.children])}
                  </optgroup>
                ))}
              </SelectField>
              <SelectField label={t("size")} value={filters.size} onChange={set("size")}>
                <option value="">{t("any")}</option>
                {setup.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </SelectField>
              <SelectField label={t("colour")} value={filters.colour} onChange={set("colour")}>
                <option value="">{t("any")}</option>
                {options(setup.colours)}
              </SelectField>
              <SelectField label={t("brand")} value={filters.brand} onChange={set("brand")}>
                <option value="">{t("any")}</option>
                {options(setup.brands)}
              </SelectField>
              <SelectField label={t("group")} value={filters.gender} onChange={set("gender")}>
                <option value="">{t("any")}</option>
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {tg(g)}
                  </option>
                ))}
              </SelectField>
              <TextField label={t("min")} inputMode="numeric" value={filters.min} onChange={set("min")} autoComplete="off" />
              <TextField label={t("max")} inputMode="numeric" value={filters.max} onChange={set("max")} autoComplete="off" />
              <Button className="self-end" onClick={() => filter(NO_FILTERS)}>
                {t("clearFilters")}
              </Button>
            </div>
          )}
          {problem && (
            <p
              key={problem.text}
              role="alert"
              className={cn("rounded-control border bg-surface px-4 py-2.5 font-semibold", problem.bad ? "animate-shake border-danger text-danger" : "border-info text-info")}
            >
              {problem.text}
            </p>
          )}
          {shown && (
            <SizeShelf
              shoe={shown.shoe}
              colourId={shown.colourId}
              size={shown.size}
              onColour={(colourId) => setShown({ ...shown, colourId })}
              onSize={(size) => setShown({ ...shown, size })}
              onAdd={(id, below) => void add({ id }, below)}
              onShoe={show}
              belowZero={setup.belowZero}
            />
          )}
          {shoes.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))] gap-3 max-sm:grid-cols-2">
              {shoes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={shown?.shoe.id === s.id}
                  onClick={() => {
                    show(s, filters.size || readQuery(q).size || (shown?.size ?? null));
                    setProblem(null);
                  }}
                  className={cn("flex flex-col overflow-hidden rounded-card border-2 bg-surface text-left", shown?.shoe.id === s.id ? "border-primary" : "border-transparent hover:border-line")}
                >
                  <ShoePicture photo={s.colours.find((c) => c.photo)?.photo ?? null} shape={s.shape ?? shapeFor(null)} hex={s.colours[0]?.hex ?? "#8a919e"} className="w-full rounded-none" />
                  <span className="flex flex-col px-3 pt-2 pb-2.5">
                    <strong className="leading-tight font-semibold">{nameOf(s, locale)}</strong>
                    <span className="text-sm text-muted tabular-nums">{s.number}</span>
                    <span className="font-semibold tabular-nums">{money(s.price)}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-card bg-surface px-6 py-10 text-center text-muted">{t(q || filters.category || filterCount ? "nothing" : "noShoes")}</p>
          )}
        </div>

        <section id="bill" aria-label={t("bill")} className="flex scroll-mt-3 flex-col gap-3.5 rounded-card bg-surface p-4.5 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setOpen({ kind: "customer" })} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-control border border-input px-3 text-left hover:bg-surface-2">
              <UserRound size={20} aria-hidden className="shrink-0" />
              <span className="min-w-0 truncate font-semibold">{bill.customer ? `${bill.customer.name}, ${bill.customer.phone}` : t("walkIn")}</span>
            </button>
            {bill.lines.length > 0 && (
              <Button variant="ghost" size="icon" aria-label={t("clear")} title={t("clear")} onClick={newBill}>
                <Trash2 size={19} aria-hidden />
              </Button>
            )}
          </div>
          <ul className="-mx-4.5 min-h-40 flex-1 overflow-y-auto px-4.5">
            {!bill.lines.length && <li className="py-12 text-center text-muted">{t("empty")}</li>}
            {bill.lines.map((l, i) => {
              const name = lineName(l);
              return (
                <li
                  key={`${l.pair.variantId}${flash.variantId === l.pair.variantId ? flash.at : ""}`}
                  className={cn("flex gap-3 border-t border-line py-3 first:border-t-0", flash.variantId === l.pair.variantId && "animate-flash")}
                >
                  <ShoePicture photo={l.pair.photo} shape={l.pair.shape} hex={l.pair.hex} className="w-15 self-start" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="leading-tight">
                        <strong className="font-semibold">{nameOf(l.pair, locale)}</strong>
                        <span className="block text-sm text-muted">
                          {nameOf({ nameEn: l.pair.colourEn, nameBn: l.pair.colourBn }, locale)}
                          {l.pair.rack && `, ${l.pair.rack}`}
                        </span>
                      </p>
                      <span className="text-2xl leading-none font-bold tabular-nums">{l.pair.size}</span>
                    </div>
                    {l.pair.displayOnly && <p className="text-sm font-medium text-warning">{t("onDisplay")}</p>}
                    {l.belowZero && <p className="text-sm font-medium text-warning">{t("belowZero")}</p>}
                    <div className="mt-1.5 flex items-center gap-1">
                      <Button size="icon" className="min-h-9 w-9" aria-label={t("less", { name })} onClick={() => setPairs(i, l.pairs - 1)}>
                        <Minus size={16} aria-hidden />
                      </Button>
                      <span className="w-7 text-center text-lg font-bold tabular-nums">{n(l.pairs)}</span>
                      <Button size="icon" className="min-h-9 w-9" aria-label={t("more", { name })} onClick={() => void add({ id: l.pair.variantId }, l.belowZero)}>
                        <Plus size={16} aria-hidden />
                      </Button>
                      {setup.discounts && (
                        <Button variant="ghost" size="icon" className="min-h-9 w-9" aria-label={t("lineDiscount", { name })} title={t("discount")} onClick={() => setOpen({ kind: "discount", line: i })}>
                          <Percent size={16} aria-hidden />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="min-h-9 w-9 text-muted" aria-label={t("remove", { name })} onClick={() => setPairs(i, 0)}>
                        <X size={17} aria-hidden />
                      </Button>
                      <span className="ml-auto text-right leading-tight tabular-nums">
                        {sum.lines[i].discount > 0 && <s className="block text-sm text-muted">{money(l.pair.price * l.pairs)}</s>}
                        <strong>{money(l.pair.price * l.pairs - sum.lines[i].discount)}</strong>
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("salesperson")}
              <select
                value={bill.salespersonId ?? ""}
                onChange={(e) => setBill((b) => ({ ...b, salespersonId: e.target.value || null }))}
                className="min-h-11 w-full rounded-control border border-input bg-surface px-2.5 text-base text-text"
              >
                <option value="">{t("nobody")}</option>
                {setup.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted">
              {t("note")}
              <input
                value={bill.note}
                maxLength={300}
                autoComplete="off"
                onChange={(e) => setBill((b) => ({ ...b, note: e.target.value }))}
                className="min-h-11 w-full rounded-control border border-input bg-surface px-2.5 text-base text-text"
              />
            </label>
          </div>
          <dl className="flex flex-col gap-1 border-t border-line pt-3 tabular-nums [&>div]:flex [&>div]:items-center [&>div]:justify-between">
            {(sum.discount > 0 || setup.discounts) && (
              <div>
                <dt>{t("subtotal")}</dt>
                <dd>{money(sum.subtotal)}</dd>
              </div>
            )}
            {(sum.discount > 0 || setup.discounts) && (
              <div>
                <dt>
                  {setup.discounts ? (
                    <button type="button" disabled={!bill.lines.length} onClick={() => setOpen({ kind: "discount", line: null })} className="min-h-9 font-semibold text-primary underline disabled:opacity-60">
                      {t("discount")}
                    </button>
                  ) : (
                    t("discount")
                  )}
                </dt>
                <dd>{sum.discount ? `−${money(sum.discount)}` : money(0)}</dd>
              </div>
            )}
            {setup.vat.mode !== "off" && (
              <div className={setup.vat.mode === "inside" ? "text-sm text-muted" : ""}>
                <dt>{t(setup.vat.mode === "inside" ? "vatInside" : "vat", { rate: n(setup.vat.rate / 100) })}</dt>
                <dd>{money(sum.vat)}</dd>
              </div>
            )}
            <div className="items-end! pt-1 font-bold">
              <dt>
                {t("total")} <span className="font-normal text-muted">{t("pairs", { pairs: sum.pairs })}</span>
              </dt>
              <dd key={sum.total} className="animate-page text-4xl leading-none">
                {money(sum.total)}
              </dd>
            </div>
          </dl>
          <div className="flex gap-2.5">
            <Button size="large" className="px-4" disabled={!bill.lines.length || busy} onClick={holdNow}>
              {t("hold")}
            </Button>
            {setup.takesMoney && (
              <Button variant="accent" size="large" className="flex-1 text-xl" disabled={!bill.lines.length || busy || !setup.drawerOpen} onClick={beginPayment}>
                {t("pay", { amount: money(sum.total) })}
              </Button>
            )}
          </div>
          {!setup.takesMoney && <p className="text-sm text-muted">{t("cannotPay")}</p>}
        </section>
      </div>
      <p className="text-sm text-muted max-lg:hidden">{t("keys")}</p>
      {bill.lines.length > 0 && (
        // On a phone the bill is below the shoes.
        <a href="#bill" className={buttonVariants({ variant: "primary", size: "large", className: "sticky bottom-3 z-10 justify-between shadow-lg lg:hidden" })}>
          <span>{[t("bill"), t("pairs", { pairs: sum.pairs })].join(", ")}</span>
          <span className="tabular-nums">{money(sum.total)}</span>
        </a>
      )}

      {open?.kind === "customer" && (
        <CustomerDialog
          canAdd={setup.addsCustomers}
          onClose={closeWindow}
          onPick={(customer) => {
            setBill((b) => ({ ...b, customer }));
            closeWindow();
          }}
        />
      )}
      {open?.kind === "held" && (
        <HeldDialog
          held={setup.held}
          blocked={bill.lines.length > 0}
          busy={busy}
          error={heldError}
          onClose={closeWindow}
          onOpen={openHeld}
          onDrop={(ids) => {
            setHeldError(null);
            start(async () => {
              const result = await dropHeld(ids).catch(() => ({ ok: false as const, error: "network" as const }));
              if (!result.ok) setHeldError(result.error);
              else void load(q, filters).catch(() => {});
            });
          }}
        />
      )}
      {open?.kind === "discount" && (open.line === null || discounted) && (
        <DiscountDialog
          title={discounted ? t("lineDiscount", { name: lineName(discounted) }) : t("billDiscount")}
          base={discounted ? discounted.pair.price * discounted.pairs : sum.subtotal - sum.lines.reduce((x, l) => x + l.discount, 0)}
          value={discounted ? discounted.discount : bill.discount}
          onClose={closeWindow}
          onSave={(discount) => saveDiscount(open.line, discount)}
        />
      )}
      {open?.kind === "approval" && (
        <ApprovalDialog
          needs={open.needs}
          onClose={closeWindow}
          onApproved={(a) => {
            setApproval(a);
            setOpen({ kind: "payment" });
          }}
        />
      )}
      {open?.kind === "payment" && (
        <PaymentDialog
          total={sum.total}
          setup={setup}
          onClose={closeWindow}
          pay={(p) => sell({ ...cartInput(), ...p, key: bill.key, total: sum.total, approval } satisfies SaleInput)}
          onSold={sold}
          onFailed={(failure) => {
            setOpen(null);
            void recover(failure);
          }}
        />
      )}
      {open?.kind === "sold" && <SoldDialog receipt={open.receipt} onNext={closeWindow} onPrint={() => print(open.receipt, setup.autoPrint)} />}
      {printer.node}
    </div>
  );
}
