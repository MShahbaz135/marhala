'use client';
import { useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { ButtonLink, Empty, Page, Sheet } from '@/ui';

const words = both({ en: { title: 'Page not found', text: 'This address does not exist. It may be old or typed wrong.', home: 'Go to the start page' }, ar: { title: 'الصفحة غير موجودة', text: 'هذا العنوان غير موجود. ربما كان قديما أو كتب بشكل خاطئ.', home: 'اذهب إلى الصفحة الرئيسية' } });
export default function NotFound() {
  const { base } = useApp(), t = useWords(words);
  return <Page title={t('title')} narrow><Sheet><Empty icon="search" title={t('text')} action={<ButtonLink look="main" href={`${base}/home`}>{t('home')}</ButtonLink>} /></Sheet></Page>;
}
