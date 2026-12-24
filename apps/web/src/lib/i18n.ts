import { brand, fillText } from '@freight/brand';

export type Locale = 'en' | 'ar';
export const locales: Locale[] = ['en', 'ar'];
/** Every feature keeps its own texts next to its screens: `const words = both({ en: {…}, ar: {…} })`. A missing Arabic text is a type error. */
export type Words<K extends string = string> = { en: Record<K, string>; ar: Record<K, string> };
export const both = <const E extends Record<string, string>>(w: { en: E; ar: { [K in keyof E]: string } }) => w as Words<Extract<keyof E, string>>;
export type Values = Record<string, string | number>;
export const fill = (text: string, locale: Locale, values: Values = {}) => fillText(text, locale, { brand: brand.name[locale], ...values });

/** 0-9 in both languages, because plates, order numbers and phones use them on the road. All times are Saudi time. */
const tag: Record<Locale, string> = { en: 'en-GB', ar: 'ar-SA-u-ca-gregory-nu-latn' };
const zone = { timeZone: 'Asia/Riyadh' } as const;
export type Format = ReturnType<typeof makeFormat>;
export function makeFormat(locale: Locale) {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag[locale], { ...zone, ...o });
  const time = f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), day = f({ day: 'numeric', month: 'short' }), dayYear = f({ day: 'numeric', month: 'short', year: 'numeric' }), week = f({ weekday: 'short' }), month = f({ month: 'short' }), monthYear = f({ month: 'long', year: 'numeric' }), key = new Intl.DateTimeFormat('en-CA', zone);
  const number = new Intl.NumberFormat(tag[locale]), compact = new Intl.NumberFormat(tag[locale], { notation: 'compact', maximumFractionDigits: 1 }), money = new Intl.NumberFormat(tag[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const unit = (n: number, u: 'day' | 'hour' | 'minute' | 'kilometer' | 'kilogram' | 'kilometer-per-hour') => new Intl.NumberFormat(tag[locale], { style: 'unit', unit: u, unitDisplay: 'short', maximumFractionDigits: u === 'kilogram' ? 2 : n < 10 && u === 'kilometer' ? 1 : 0 }).format(n);
  const f2 = {
    number: (n: number) => number.format(n),
    /** 80,250 becomes "80.3K", for graphs and big numbers. */
    short: (n: number) => Math.abs(n) < 10_000 ? number.format(Math.round(n)) : compact.format(n),
    weekday: (d: string | number | Date) => week.format(new Date(d)), month: (d: string | number | Date) => month.format(new Date(d)), monthYear: (d: string | number | Date) => monthYear.format(new Date(d)),
    /** Halalas to "SAR 2,640.00". Whole numbers until the last step, so nothing is lost. */
    money: (halalas: number | null | undefined) => halalas === null || halalas === undefined ? '–' : locale === 'ar' ? `${money.format(halalas / 100)} ر.س` : `SAR ${money.format(halalas / 100)}`,
    clock: (d: string | number | Date) => time.format(new Date(d)),
    date: (d: string | number | Date) => { const x = new Date(d); return key.format(x).slice(0, 4) === key.format(new Date()).slice(0, 4) ? day.format(x) : dayYear.format(x); },
    /** Always with the year: "24 Dec 2026". */
    fullDate: (d: string | number | Date) => dayYear.format(new Date(d)),
    /** "14:20" today, "Thu 14:20" within a week, else "3 Jan, 14:20". */
    when(d: string | number | Date | null | undefined) {
      if (!d) return '–';
      const x = new Date(d), days = Math.round((Date.parse(key.format(x)) - Date.parse(key.format(new Date()))) / 86_400_000);
      return days === 0 ? time.format(x) : Math.abs(days) < 7 ? `${week.format(x)} ${time.format(x)}` : `${f2.date(x)}${locale === 'ar' ? '،' : ','} ${time.format(x)}`;
    },
    km: (n: number) => unit(n, 'kilometer'), kg: (n: number) => unit(n, 'kilogram'), speed: (n: number) => unit(n, 'kilometer-per-hour'),
    /** 134 minutes becomes "2 hr 14 min". */
    span(minutes: number) {
      const m = Math.max(0, Math.round(minutes)), h = Math.floor(m / 60), rest = m % 60;
      if (h >= 48) return unit(Math.floor(h / 24), 'day');
      return h ? `${unit(h, 'hour')}${rest && h < 10 ? ` ${unit(rest, 'minute')}` : ''}` : unit(m, 'minute');
    },
  };
  return f2;
}
/** Saudi wall time for `<input type="datetime-local">` and back. Saudi Arabia has no summer time. */
export const toLocalInput = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16);
export const fromLocalInput = (v: string) => new Date(`${v}:00+03:00`).toISOString();
