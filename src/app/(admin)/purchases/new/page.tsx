import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { requireActor } from "@/modules/access/session";
import { buys } from "@/modules/purchasing/access";
import { purchaseLists } from "../form-data";
import { PurchaseForm } from "../purchase-form";

export default async function NewPurchasePage({ searchParams }: { searchParams: Promise<{ supplier?: string | string[] }> }) {
  const actor = await requireActor();
  if (!buys(actor)) return <NoAccess />;
  const [t, lists, { supplier }] = await Promise.all([getTranslations("purchase"), purchaseLists(actor), searchParams]);
  return (
    <Page title={t("newTitle")}>
      <PurchaseForm
        lists={lists}
        purchase={{
          id: null,
          supplierId: lists.suppliers.find((s) => s.id === supplier)?.id ?? "",
          date: lists.today,
          reference: "",
          discount: "",
          vat: "",
          transport: "",
          transportInBill: true,
          note: "",
          shoes: [],
          gone: [],
        }}
      />
    </Page>
  );
}
