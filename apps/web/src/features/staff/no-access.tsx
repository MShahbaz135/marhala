'use client';
import { useMe, useWords, type Me } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Empty, Page, Sheet } from '@/ui';

const words = both({ en: { text: 'You may not see this page. Ask a staff admin.' }, ar: { text: 'ليست لديك صلاحية عرض هذه الصفحة. اطلبها من مدير الفريق.' } });

/** A page for some staff only. Anyone else gets one plain sentence, and nothing is asked from the API. */
export function Only({ title, may, children }: { title: string; may: (me: Me) => boolean; children: React.ReactNode }) {
  const me = useMe().data, t = useWords(words);
  if (!me) return null;
  return may(me) ? children : <Page title={title}><Sheet><Empty icon="info" title={t('text')} /></Sheet></Page>;
}
