import { brand, counted as count, fillText } from '@freight/brand';
export type Locale = 'en' | 'ar';
export type Words<K extends string = string> = { en: Record<K, string>; ar: Record<K, string> };
export const both = <const E extends Record<string, string>>(w: { en: E; ar: { [K in keyof E]: string } }) => w as Words<Extract<keyof E, string>>;
export type Values = Record<string, string | number>;
export const fill = (text: string, locale: Locale, values: Values = {}) => fillText(text, locale, { brand: brand.name[locale], ...values });
/** A counted thing: "1 package", "2 packages". The Arabic forms are explained in the brand package. */
export type Noun = { en: [one: string, more: string]; ar: [one: string, two: string, few: string, many: string, hundred: string] };
export const counted = (n: number, locale: Locale, noun: Noun) => count(n, noun[locale], locale);
export const PACKAGES: Noun = { en: ['package', 'packages'], ar: ['طرد واحد', 'طردان', 'طرود', 'طردا', 'طرد'] };
/** Phones differ in what their JavaScript knows about dates, so this uses only simple parts. Saudi time, digits 0-9. */
const DAYS = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] }, MONTHS = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] };
const saudi = (d: string | number | Date) => new Date(new Date(d).getTime() + 3 * 3_600_000);
export function makeFormat(l: Locale) {
  const clock = (d: string | number | Date) => saudi(d).toISOString().slice(11, 16), number = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
  return {
    clock, number,
    when(d: string | null | undefined, now = Date.now()) { if (!d) return '–'; const x = saudi(d), days = Math.floor(x.getTime() / 86_400_000) - Math.floor(saudi(now).getTime() / 86_400_000); return days === 0 ? clock(d) : Math.abs(days) < 7 ? `${DAYS[l][x.getUTCDay()]} ${clock(d)}` : `${x.getUTCDate()} ${MONTHS[l][x.getUTCMonth()]} ${clock(d)}`; },
    distance: (m: number) => m < 950 ? `${number(Math.round(m / 50) * 50)} ${l === 'ar' ? 'م' : 'm'}` : `${m < 9950 ? (m / 1000).toFixed(1) : number(m / 1000)} ${l === 'ar' ? 'كم' : 'km'}`,
    kg: (n: number) => `${number(n)} ${l === 'ar' ? 'كغم' : 'kg'}`,
    money: (h: number | null | undefined) => h === null || h === undefined ? '–' : l === 'ar' ? `${number(Math.floor(h / 100))}.${String(h % 100).padStart(2, '0')} ر.س` : `SAR ${number(Math.floor(h / 100))}.${String(h % 100).padStart(2, '0')}`,
  };
}
export type Format = ReturnType<typeof makeFormat>;
