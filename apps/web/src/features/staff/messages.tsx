'use client';
import { useState } from 'react';
import { common } from '@/lib/words';
import { useApp, useList, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Code, Notice, Page, Search, Table, Tag } from '@/ui';
import { Only } from './no-access';

const words = both({
  en: { title: 'Messages', notice: 'Nothing here is really sent. This is a test list of the SMS, email and app messages the platform would send.', to: 'To', message: 'Message', kind: 'Kind', when: 'When', sms: 'SMS', email: 'Email', push: 'App message', none: 'No messages found.' },
  ar: { title: 'الرسائل', notice: 'لا يرسل شيء من هنا فعلا. هذه قائمة تجريبية بالرسائل النصية والبريد ورسائل التطبيق التي كانت المنصة سترسلها.', to: 'إلى', message: 'الرسالة', kind: 'النوع', when: 'متى', sms: 'رسالة نصية', email: 'بريد إلكتروني', push: 'إشعار التطبيق', none: 'لا توجد رسائل.' },
});

export function MessagesPage() {
  const t = useWords(words);
  return <Only title={t('title')} may={(me) => me.role === 'staff_admin'}><Messages /></Only>;
}

function Messages() {
  const { f } = useApp(), t = useWords(words), c = useWords(common), [recipient, setRecipient] = useState(''), list = useList('/admin/outbox', { recipient });
  return (
    <Page title={t('title')} tools={<Search className="w-full tab:w-90" label={c('find_message')} value={recipient} onChange={setRecipient} />}>
      <Notice kind="info">{t('notice')}</Notice>
      <Table label={t('title')} list={list} rowKey={(m) => String(m.id)} empty={t('none')} columns={[
        { title: t('to'), main: true, cell: (m) => <Code>{m.recipient}</Code> },
        { title: t('kind'), cell: (m) => <Tag>{t(m.channel)}</Tag> },
        { title: t('message'), cell: (m) => <span dir="auto" className="block wrap-anywhere">{m.subject && <b className="block font-medium">{m.subject}</b>}{m.body}</span> },
        { title: t('when'), end: true, cell: (m) => f.when(m.createdAt) },
      ]} />
    </Page>);
}
