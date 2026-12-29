'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { mutate } from 'swr';
import { api, auth, type Item } from '@/lib/api';
import { can, refresh, useApp, useList, useMe, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Code, Confirm, Page, Phone, RowActions, Search, Table, Tag, toast } from '@/ui';
import { roles } from './words';

const words = both({
  en: { title: 'Users', role: 'Role', active: 'Can sign in', blocked: 'Blocked', block: 'Block', unblock: 'Unblock', block_title: 'Block this person?', block_text: '{name} is signed out and cannot sign in until unblocked.', unblock_title: 'Unblock this person?', unblock_text: '{name} can sign in again.', was_blocked: 'Person blocked', was_unblocked: 'Person unblocked', sign_as: 'Sign in as', sign_title: 'Sign in as {name}?', sign_text: 'You will see and do what this person can. It is written in the activity log with your reason.', none: 'No person found.' },
  ar: { title: 'المستخدمون', role: 'الدور', active: 'يمكنه الدخول', blocked: 'موقوف', block: 'إيقاف', unblock: 'إلغاء الإيقاف', block_title: 'إيقاف هذا الشخص؟', block_text: 'سيتم تسجيل خروج {name} ولن يتمكن من الدخول حتى إلغاء الإيقاف.', unblock_title: 'إلغاء الإيقاف؟', unblock_text: 'سيتمكن {name} من الدخول مرة أخرى.', was_blocked: 'تم إيقاف الشخص', was_unblocked: 'تم إلغاء الإيقاف', sign_as: 'الدخول باسمه', sign_title: 'الدخول باسم {name}؟', sign_text: 'سترى وتفعل ما يستطيعه هذا الشخص. يسجل ذلك مع السبب في سجل النشاط.', none: 'لم يتم العثور على أحد.' },
});
type User = Item<'/admin/users'>;

export function Users() {
  const me = useMe().data, t = useWords(words), c = useWords(common), r = useWords(roles), { base } = useApp(), router = useRouter();
  const [search, setSearch] = useState(''), [blocking, setBlocking] = useState<User | null>(null), [as, setAs] = useState<User | null>(null);
  const list = useList('/admin/users', { search }), mayBlock = !!me && can(me, 'users:delete'), maySign = !!me && can(me, 'login_as:write');
  const outside = (u: User) => !u.role.startsWith('staff');
  return (
    <Page title={t('title')} tools={<Search className="w-full tab:w-90" label={c('find_person')} value={search} onChange={setSearch} />}>
      <Table label={t('title')} list={list} rowKey={(u) => u.id} empty={t('none')} columns={[
        { title: c('person'), main: true, cell: (u) => <span><bdi>{u.fullName}</bdi><span className="block text-small font-normal text-ink-soft"><Code>{u.email}</Code></span></span> },
        { title: c('phone'), cell: (u) => <Phone number={u.phone} /> },
        { title: t('role'), cell: (u) => r(u.role) },
        { title: c('company'), roomy: true, cell: (u) => u.companyName ? <bdi>{u.companyName}</bdi> : '–' },
        { title: c('status'), cell: (u) => <Tag kind={u.isActive ? 'good' : 'bad'}>{t(u.isActive ? 'active' : 'blocked')}</Tag> },
        ...(mayBlock || maySign ? [{ title: '', end: true, cell: (u: User) => outside(u) && <RowActions>
          {maySign && u.isActive && u.role !== 'driver' && <Button small icon="key" onClick={() => setAs(u)}>{t('sign_as')}</Button>}
          {mayBlock && <Button small look={u.isActive ? 'plain' : 'soft'} onClick={() => setBlocking(u)}>{t(u.isActive ? 'block' : 'unblock')}</Button>}
        </RowActions> }] : []),
      ]} />
      <Confirm title={t(blocking?.isActive ? 'block_title' : 'unblock_title')} open={!!blocking} onClose={() => setBlocking(null)} action={t(blocking?.isActive ? 'block' : 'unblock')} danger={blocking?.isActive}
        onConfirm={async () => { const u = blocking!; await api.patch('/admin/users/{id}', { isActive: !u.isActive }, { id: u.id }); await refresh('/admin/users'); toast(t(u.isActive ? 'was_blocked' : 'was_unblocked')); }}>{t(blocking?.isActive ? 'block_text' : 'unblock_text', { name: blocking?.fullName ?? '' })}</Confirm>
      <Confirm title={t('sign_title', { name: as?.fullName ?? '' })} open={!!as} onClose={() => setAs(null)} action={t('sign_as')} reason={c('reason')}
        onConfirm={async (reason) => { await auth.loginAs(as!.id, reason ?? ''); await mutate(() => true, undefined, { revalidate: true }); router.push(`${base}/home`); }}>{t('sign_text')}</Confirm>
    </Page>);
}
