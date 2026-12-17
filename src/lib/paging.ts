export const PAGE_SIZE = 50;

export type ListSearch = Promise<{ q?: string | string[]; page?: string | string[] }>;

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export async function readSearch(search: ListSearch) {
  const { q, page } = await search;
  return { q: (first(q) ?? "").trim().slice(0, 200), page: Math.max(1, Math.trunc(Number(first(page))) || 1) };
}

/** Keeps the page inside the list, for example after the last page was deleted. */
export function pageWindow(page: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  return { pages, page: current, skip: (current - 1) * PAGE_SIZE, take: PAGE_SIZE };
}
