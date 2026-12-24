/** The page numbers to show, never more than seven. `null` is a gap: 1 … 4 5 6 … 12. */
export function pagesShown(page: number, pages: number): (number | null)[] {
  const row = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
  if (pages <= 7) return row(1, pages);
  if (page <= 4) return [...row(1, 5), null, pages];
  if (page >= pages - 3) return [1, null, ...row(pages - 4, 5)];
  return [1, null, page - 1, page, page + 1, null, pages];
}
