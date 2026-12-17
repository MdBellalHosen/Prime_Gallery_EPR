import type { PrismaClient } from "@/generated/prisma/client";
import { defaultLocation } from "@/modules/inventory/stock";
import type { AttributeKind } from "./list-kinds";

type Name = [en: string, bn: string];

/** PRD 5.5 */
const CATEGORIES: [Name, Name[]][] = [
  [
    ["Men", "পুরুষ"],
    [
      ["Formal", "ফরমাল"],
      ["Loafer", "লোফার"],
      ["Casual", "ক্যাজুয়াল"],
      ["Sneaker", "স্নিকার"],
      ["Sports", "স্পোর্টস"],
      ["Sandal", "স্যান্ডেল"],
      ["Slipper", "স্লিপার"],
      ["Boot", "বুট"],
      ["Nagra", "নাগরা"],
    ],
  ],
  [
    ["Women", "মহিলা"],
    [
      ["Heel", "হিল"],
      ["Flat", "ফ্ল্যাট"],
      ["Pump", "পাম্প"],
      ["Sandal", "স্যান্ডেল"],
      ["Sneaker", "স্নিকার"],
      ["Slipper", "স্লিপার"],
      ["Nagra", "নাগরা"],
      ["Boot", "বুট"],
      ["Bridal", "ব্রাইডাল"],
    ],
  ],
  [
    ["Kids", "শিশু"],
    [
      ["School shoe", "স্কুল জুতা"],
      ["Sneaker", "স্নিকার"],
      ["Sandal", "স্যান্ডেল"],
      ["Baby shoe", "বেবি জুতা"],
      ["Party", "পার্টি"],
    ],
  ],
  [
    ["Accessories", "অ্যাকসেসরিজ"],
    [
      ["Socks", "মোজা"],
      ["Insole", "ইনসোল"],
      ["Lace", "ফিতা"],
      ["Polish", "পলিশ"],
      ["Brush", "ব্রাশ"],
      ["Shoe tree", "শু ট্রি"],
      ["Belt", "বেল্ট"],
      ["Wallet", "ওয়ালেট"],
      ["Bag", "ব্যাগ"],
    ],
  ],
];

const COLOURS: [...Name, code: string, hex: string][] = [
  ["Black", "কালো", "BLK", "#23262e"],
  ["White", "সাদা", "WHT", "#f4f5f7"],
  ["Brown", "বাদামি", "BRN", "#6e432b"],
  ["Tan", "ট্যান", "TAN", "#c08a52"],
  ["Navy", "নেভি", "NVY", "#22365f"],
  ["Blue", "নীল", "BLU", "#2f62c0"],
  ["Red", "লাল", "RED", "#b3261e"],
  ["Maroon", "মেরুন", "MRN", "#6d1f2c"],
  ["Green", "সবুজ", "GRN", "#2c6e49"],
  ["Olive", "জলপাই", "OLV", "#6b6b3a"],
  ["Grey", "ধূসর", "GRY", "#8a919e"],
  ["Beige", "বেইজ", "BEI", "#d9c7a7"],
  ["Pink", "গোলাপি", "PNK", "#df8fa8"],
  ["Gold", "সোনালি", "GLD", "#c9a24a"],
  ["Silver", "রুপালি", "SLV", "#bfc5cf"],
  ["Yellow", "হলুদ", "YLW", "#e5b92e"],
];

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

/** PRD 5.2. UK, US and cm stay empty: they differ by brand, so the shop fills them in. */
const SIZE_CHARTS: [...Name, sizes: string[]][] = [
  ["Men", "পুরুষ", range(39, 45)],
  ["Women", "মহিলা", range(35, 41)],
  ["Boys and girls", "ছেলে ও মেয়ে", range(28, 38)],
  ["Kids", "শিশু", range(18, 27)],
  ["Free size", "ফ্রি সাইজ", ["Free"]],
];

const ATTRIBUTES: Record<AttributeKind, Name[]> = {
  material: [
    ["Leather", "চামড়া"],
    ["Artificial leather", "কৃত্রিম চামড়া"],
    ["Suede", "সোয়েড"],
    ["Canvas", "ক্যানভাস"],
    ["Mesh", "মেশ"],
    ["Rubber", "রাবার"],
    ["Fabric", "কাপড়"],
  ],
  sole: [
    ["TPR", "টিপিআর"],
    ["PU", "পিইউ"],
    ["EVA", "ইভিএ"],
    ["Rubber", "রাবার"],
    ["Leather", "চামড়া"],
    ["PVC", "পিভিসি"],
  ],
  occasion: [
    ["Office", "অফিস"],
    ["Casual", "ক্যাজুয়াল"],
    ["Party", "পার্টি"],
    ["Wedding", "বিয়ে"],
    ["Sports", "খেলাধুলা"],
    ["School", "স্কুল"],
  ],
  season: [
    ["All year", "সারা বছর"],
    ["Eid", "ঈদ"],
    ["Puja", "পূজা"],
    ["Winter", "শীত"],
    ["Summer", "গ্রীষ্ম"],
  ],
};

/** Fills each list once, when it is completely empty. A list the shop has changed is left alone. */
export async function seedCatalogue(db: PrismaClient) {
  await db.$transaction(async (tx) => {
    await defaultLocation(tx);
    if (!(await tx.category.count()))
      for (const [i, [[nameEn, nameBn], children]] of CATEGORIES.entries())
        await tx.category.create({
          data: {
            nameEn,
            nameBn,
            sort: i,
            children: { create: children.map(([en, bn], sort) => ({ nameEn: en, nameBn: bn, sort })) },
          },
        });
    if (!(await tx.colour.count()))
      await tx.colour.createMany({ data: COLOURS.map(([nameEn, nameBn, code, hex]) => ({ nameEn, nameBn, code, hex })) });
    if (!(await tx.sizeChart.count()))
      for (const [nameEn, nameBn, sizes] of SIZE_CHARTS)
        await tx.sizeChart.create({ data: { nameEn, nameBn, sizes: { create: sizes.map((label, sort) => ({ label, sort })) } } });
    if (!(await tx.attribute.count()))
      await tx.attribute.createMany({
        data: Object.entries(ATTRIBUTES).flatMap(([kind, names]) =>
          names.map(([nameEn, nameBn]) => ({ kind: kind as AttributeKind, nameEn, nameBn })),
        ),
      });
  });
}
