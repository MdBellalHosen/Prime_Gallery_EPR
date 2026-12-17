"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Barcode } from "@/components/barcode";
import { formatDateTime, formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { fromPoisha } from "@/lib/poisha";
import { invoiceCode } from "@/modules/selling/math";
import type { ReceiptData } from "@/modules/selling/receipt";
import type { ReceiptShop } from "@/modules/selling/words";

type Props = { sale: ReceiptData; shop: ReceiptShop; duplicate: boolean };
type Word = Exclude<keyof ReceiptShop["words"]["en"], "method">;

function useWords({ language, words }: ReceiptShop) {
  // With both languages, numbers are in English digits so everybody can read them.
  const locale = language === "bn" ? ("bn" as const) : ("en" as const);
  const both = (en: string, bn: string | null) =>
    language === "en" ? en : language === "bn" ? (bn ?? en) : bn && bn !== en ? `${en} / ${bn}` : en;
  return {
    w: (word: Word) => both(words.en[word], words.bn[word]),
    method: (m: keyof typeof words.en.method) => both(words.en.method[m], words.bn.method[m]),
    name: (n: { en: string; bn: string | null }) => both(n.en, n.bn),
    money: (poisha: number) => formatMoney(fromPoisha(poisha), locale),
    count: (value: number) => formatNumber(value, locale),
    when: (iso: string) => formatDateTime(new Date(iso), locale),
  };
}

/** Always black on white (PRD UI-11). Rolls are 80 or 58 mm, sheets are A5 or A4. */
export function Receipt({ sale, shop, duplicate }: Props) {
  const { w, method, name, money, count, when } = useWords(shop);
  const sheet = shop.paper === "A5" || shop.paper === "A4";
  const width = { "80": "72mm", "58": "48mm", A5: "128mm", A4: "180mm" }[shop.paper];
  const base = { "80": "3.3mm", "58": "2.9mm", A5: "3.6mm", A4: "4mm" }[shop.paper];
  const rows: [string, string][] = [
    [`${w("subtotal")} (${w("pairs")}: ${count(sale.pairs)})`, money(sale.subtotal)],
    ...(sale.discount ? [[w("discount"), `−${money(sale.discount)}`] as [string, string]] : []),
    ...(sale.vatMode === "top" ? [[`${w("vat")} ${Number(sale.vatRate)}%`, money(sale.vat)] as [string, string]] : []),
  ];
  const facts: [string, string][] = [
    [w("bill"), sale.number],
    [w("date"), when(sale.at)],
    [w("cashier"), sale.cashier],
    ...(sale.salesperson ? [[w("soldBy"), sale.salesperson] as [string, string]] : []),
    ...(sale.customer ? [[w("customer"), `${sale.customer.name}, ${sale.customer.phone}`] as [string, string]] : []),
  ];
  return (
    <article className="bg-white leading-[1.3] text-black tabular-nums" style={{ width, fontSize: base }}>
      <header className={sheet ? "flex justify-between gap-[6mm]" : "text-center"}>
        <div>
          <p className="font-bold" style={{ fontSize: "1.55em" }}>
            {name({ en: shop.nameEn, bn: shop.nameBn })}
          </p>
          {shop.address && <p className="whitespace-pre-line">{shop.address}</p>}
          {shop.phone && <p>{`${w("phone")}: ${shop.phone}`}</p>}
          {shop.vatNumber && <p>{`${w("bin")}: ${shop.vatNumber}`}</p>}
        </div>
        {(sale.isVoid || duplicate) && (
          <p className="my-[1mm] self-start border border-black px-[2mm] text-center font-bold">{w(sale.isVoid ? "void" : "duplicate")}</p>
        )}
      </header>
      <dl className="my-[2mm] border-y border-dashed border-black py-[1.5mm]">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-[3mm]">
            <dt>{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {sale.lines.map((l, i) => (
        <div key={i} className="mb-[1.5mm] break-inside-avoid">
          <div className="flex justify-between gap-[2mm]">
            <span className="font-semibold">{name(l.name)}</span>
            <span className="font-bold whitespace-nowrap">{`${w("size")} ${l.size}`}</span>
          </div>
          <div>{`${l.number}, ${name(l.colour)}`}</div>
          <div className="flex justify-between gap-[2mm]">
            <span>
              {`${count(l.pairs)} × ${money(l.price)}`}
              {l.discount > 0 && `, ${w("discount")} ${money(l.discount)}`}
            </span>
            <span className="font-semibold">{money(l.total)}</span>
          </div>
        </div>
      ))}
      <dl className="border-t border-dashed border-black pt-[1.5mm]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-[3mm]">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        <div className="my-[1mm] flex items-baseline justify-between gap-[3mm] font-bold" style={{ fontSize: "1.5em" }}>
          <dt>{w("total")}</dt>
          <dd>{money(sale.total)}</dd>
        </div>
        {sale.vatMode === "inside" && (
          <div className="flex justify-between gap-[3mm]">
            <dt>{`${w("vatIncluded")} ${Number(sale.vatRate)}%`}</dt>
            <dd>{money(sale.vat)}</dd>
          </div>
        )}
        {sale.payments.map((p, i) => (
          <div key={i} className="flex justify-between gap-[3mm]">
            <dt>
              {method(p.method)}
              {p.reference && ` ${p.reference}`}
            </dt>
            <dd>{money(p.amount)}</dd>
          </div>
        ))}
        {sale.received !== null && sale.change > 0 && (
          <>
            <div className="flex justify-between gap-[3mm]">
              <dt>{w("received")}</dt>
              <dd>{money(sale.received)}</dd>
            </div>
            <div className="flex justify-between gap-[3mm] font-semibold">
              <dt>{w("change")}</dt>
              <dd>{money(sale.change)}</dd>
            </div>
          </>
        )}
      </dl>
      {sale.note && <p className="mt-[1.5mm]">{sale.note}</p>}
      <footer className="mt-[2.5mm] text-center">
        {shop.footer && <p className="mb-[2mm]">{shop.footer}</p>}
        <div className="mx-auto h-[10mm] max-w-[60mm]">
          <Barcode text={invoiceCode(sale.number)} className="size-full" />
        </div>
        <p>{sale.number}</p>
      </footer>
    </article>
  );
}

/** Returns the hidden receipt to put on the page, and `print` to send one to the printer. */
export function useReceiptPrinter(shop: ReceiptShop) {
  const [job, setJob] = useState<{ sale: ReceiptData; duplicate: boolean } | null>(null);
  const sheet = shop.paper === "A5" || shop.paper === "A4";
  const node =
    job &&
    createPortal(
      <div
        id="print-receipt"
        ref={(el) => {
          if (!el || el.dataset.sent) return;
          el.dataset.sent = "yes";
          // A roll is cut after the last line, so the page is exactly as long as the receipt.
          const mm = Math.ceil(el.offsetHeight / (96 / 25.4)) + 6;
          const style = document.createElement("style");
          style.textContent = sheet ? `@page{size:${shop.paper};margin:10mm}` : `@page{size:${shop.paper}mm ${mm}mm;margin:3mm ${shop.paper === "80" ? 4 : 5}mm}`;
          el.append(style);
          addEventListener("afterprint", () => setJob(null), { once: true });
          setTimeout(() => window.print(), 60);
        }}
      >
        <Receipt sale={job.sale} duplicate={job.duplicate} shop={shop} />
      </div>,
      document.body,
    );
  return { node, print: (sale: ReceiptData, duplicate: boolean) => setJob({ sale, duplicate }) };
}
