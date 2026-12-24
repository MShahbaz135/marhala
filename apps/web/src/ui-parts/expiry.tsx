'use client';
import { useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Tag } from '@/ui';

const words = both({ en: { expired: 'Expired {date}', soon: 'Expires {date}' }, ar: { expired: 'انتهى في {date}', soon: 'ينتهي في {date}' } });
/** Today in Saudi Arabia, as `2026-12-23`. */
export const today = (plusDays = 0) => new Date(Date.now() + (3 + plusDays * 24) * 3_600_000).toISOString().slice(0, 10);

/** A date such as a licence expiry: danger when past, warning within `days`. The word says it too, not only the colour. */
export function Expiry({ date, days = 30 }: { date: string | null; days?: number }) {
  const { f } = useApp(), t = useWords(words);
  if (!date) return <>–</>;
  const shown = f.date(`${date}T12:00:00+03:00`);
  if (date < today()) return <Tag kind="bad">{t('expired', { date: shown })}</Tag>;
  return date <= today(days) ? <Tag kind="warn">{t('soon', { date: shown })}</Tag> : <span className="whitespace-nowrap">{shown}</span>;
}
