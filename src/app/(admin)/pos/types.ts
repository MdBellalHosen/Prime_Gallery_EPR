import type { PosPair } from "@/modules/selling/find";
import type { Discount, VatMode } from "@/modules/selling/math";
import type { PosCustomer } from "@/modules/selling/pos.actions";
import type { ReceiptShop } from "@/modules/selling/words";
import type { Method } from "@/modules/purchasing/methods";

type Name = { nameEn: string; nameBn: string | null };
export type PosSetup = {
  actorId: string;
  shop: ReceiptShop;
  vat: { mode: VatMode; rate: number };
  methods: Method[];
  referenceMethods: Method[];
  pairCheck: boolean;
  autoPrint: boolean;
  categories: (Name & { id: string; children: (Name & { id: string })[] })[];
  brands: (Name & { id: string })[];
  colours: (Name & { id: string })[];
  sizes: string[];
  people: { id: string; name: string }[];
  held: { id: string; pairs: number; total: string; customer: string | null; note: string | null; by: string; until: string; late: boolean }[];
  drawerOpen: boolean;
  takesMoney: boolean;
  opensDrawer: boolean;
  discounts: boolean;
  belowZero: boolean;
  addsCustomers: boolean;
};

export type Line = { pair: PosPair; pairs: number; discount: Discount | null; belowZero?: boolean };
export type OpenBill = {
  /** Sent with the sale, so the same bill can never be sold twice. */
  key: string;
  lines: Line[];
  discount: Discount | null;
  customer: PosCustomer | null;
  salespersonId: string | null;
  note: string;
};
