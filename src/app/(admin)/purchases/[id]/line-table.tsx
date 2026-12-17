import { getLocale, getTranslations } from "next-intl/server";
import { Swatch } from "@/components/shoe-art";
import { formatNumber } from "@/lib/format";
import type { ViewShoe } from "@/modules/purchasing/view";

/** Ordered and arrived pairs of one shoe, by colour and size. */
export async function LineTable({ shoe }: { shoe: ViewShoe }) {
  const [t, ts, locale] = await Promise.all([getTranslations("purchase"), getTranslations("shoe"), getLocale()]);
  const n = (value: number) => formatNumber(value, locale);
  return (
    <div className="overflow-x-auto pb-1">
      <table className="border-separate border-spacing-0 tabular-nums">
        <thead>
          <tr>
            <th scope="col" className="pr-4 text-left font-medium text-muted">
              {t("arrived")}
            </th>
            {shoe.sizes.map((s) => (
              <th key={s.id} scope="col" className="min-w-13 px-1 pb-1 text-xl font-bold">
                {s.label}
              </th>
            ))}
            <th scope="col" className="pl-4 text-right font-medium text-muted">
              {ts("rowTotal")}
            </th>
          </tr>
        </thead>
        <tbody>
          {shoe.colours.map((c) => {
            const row = shoe.sizes.map((s) => shoe.boxes[`${c.id}|${s.id}`]);
            const sum = (key: "pairs" | "received") => row.reduce((total, l) => total + (l?.[key] ?? 0), 0);
            return (
              <tr key={c.id}>
                <th scope="row" className="py-1.5 pr-4 text-left font-semibold whitespace-nowrap">
                  <span className="flex items-center gap-2.5">
                    <Swatch hex={c.hex} />
                    {c.name}
                  </span>
                </th>
                {row.map((line, i) => (
                  <td key={shoe.sizes[i].id} className="px-1 py-1.5 text-center">
                    {line && (
                      <>
                        <strong className={`text-lg ${line.received < line.pairs ? "text-warning" : ""}`}>{n(line.received)}</strong>
                        {line.received < line.pairs && <span className="text-muted">{`/${n(line.pairs)}`}</span>}
                      </>
                    )}
                  </td>
                ))}
                <td className="pl-4 text-right text-lg font-bold">
                  {n(sum("received"))}
                  {sum("received") < sum("pairs") && <span className="font-normal text-muted">{`/${n(sum("pairs"))}`}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
