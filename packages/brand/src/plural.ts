/**
 * Counted things in a text: `{n|package|packages}` in English and `{n|طرد واحد|طردان|طرود|طردا|طرد}` in Arabic.
 * English: one, more. Arabic: one and two (whole words, without the number), 3 to 10, 11 to 99, and 0 or 100.
 */
export function counted(n: number, forms: string[], locale: 'en' | 'ar', number = String(n)): string {
  if (locale === 'en') return `${number} ${n === 1 ? forms[0] : forms[1]}`;
  if (n === 1) return forms[0]!;
  if (n === 2) return forms[1]!;
  const rest = n % 100;
  return `${number} ${rest >= 3 && rest <= 10 ? forms[2] : rest >= 11 ? forms[3] : forms[4]}`;
}
/** Puts the values into a text. */
export function fillText(text: string, locale: 'en' | 'ar', values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)((?:\|[^|{}]+)*)\}/g, (_, key: string, forms: string) => forms ? counted(Number(values[key] ?? 0), forms.slice(1).split('|'), locale) : String(values[key] ?? ''));
}
