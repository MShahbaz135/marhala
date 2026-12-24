'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { groupOf, refresh, useAction, useApp, useGet, useList, useMe, useWords } from '@/lib/app';
import { Button, Page, Table, Tabs, Tag, toast } from '@/ui';
import { words } from './words';

type Note = Item<'/notifications'>;

export function Notifications() {
  const { base, f, locale } = useApp(), t = useWords(words), me = useMe().data, router = useRouter(), [tab, setTab] = useState<'all' | 'unread'>('all');
  const list = useList('/notifications', { unread: tab === 'unread' }), unread = useGet('/notifications/count').data?.unread;
  const readAll = useAction(async () => { await api.post('/notifications/read', {}); await refresh('/notifications'); toast(t('all_read')); });

  const sentence = (n: Note) => {
    const data = n.data as Record<string, string>, key = (n.type in words.en ? n.type : 'other') as 'other';
    return t(key, { ...data, name: (locale === 'ar' ? data.nameAr : data.nameEn) ?? '' });
  };
  const linkOf = (n: Note) => {
    if (!n.entityId || !n.entity) return null;
    if (n.entity === 'company') return me && groupOf(me) === 'staff' ? `${base}/companies/${n.entityId}` : `${base}/company`;
    return `${base}/${n.entity}s/${n.entityId}`;
  };
  const open = async (n: Note) => {
    const link = linkOf(n);
    if (!n.readAt) { try { await api.post('/notifications/read', { ids: [n.id] }); await refresh('/notifications'); } catch (e) { toast(e as never); } }
    if (link) router.push(link);
  };
  return (
    <Page title={t('title')} narrow actions={!!unread && <Button icon="check" busy={readAll.busy} onClick={() => { void readAll.go(); }}>{t('read_all')}</Button>}
      tools={<Tabs label={t('filter')} value={tab} onChange={setTab} options={[['all', t('all')], ['unread', t('unread')]]} />}>
      <Table label={t('title')} list={list} rowKey={(n) => n.id} onOpen={(n) => { void open(n); }} empty={tab === 'unread' ? t('empty_unread') : t('empty')} columns={[
        { title: t('what'), main: true, cell: (n) => <span className="inline-flex flex-wrap items-center gap-2">{!n.readAt && <Tag kind="accent">{t('new')}</Tag>}<span className={n.readAt ? 'font-normal text-ink-soft' : ''}>{sentence(n)}</span></span> },
        { title: t('when'), end: true, width: '10rem', cell: (n) => <span className="whitespace-nowrap text-ink-soft">{f.when(n.createdAt)}</span> },
      ]} />
    </Page>);
}
