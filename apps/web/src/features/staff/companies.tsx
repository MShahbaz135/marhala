'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { can, refresh, useApp, useGet, useList, useMe, useName, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common, companyStates } from '@/lib/words';
import { Button, Code, Confirm, Loaded, Notice, Page, Search, SelectField, Table, Tabs, Tag, toast } from '@/ui';
import { CompanyFacts, COMPANY_TAG, type CompanyData } from '@/features/company/company';
import { Documents } from '@/ui-parts/documents';

const words = both({
  en: { title: 'Companies', cr: 'Registration number', sent: 'Sent on', any_kind: 'Shippers and carriers', none: 'No companies here.', approve: 'Approve', reject: 'Reject', approve_title: 'Approve this company?', approve_text: '{name} can then use the platform.', reject_title: 'Reject this company?', reject_text: 'The company sees your reason and can correct its details.', approved: 'Company approved', rejected: 'Company rejected', reason_was: 'Reason for rejection: {reason}' },
  ar: { title: 'الشركات', cr: 'رقم السجل', sent: 'تاريخ الإرسال', any_kind: 'الشاحنون والناقلون', none: 'لا توجد شركات هنا.', approve: 'اعتماد', reject: 'رفض', approve_title: 'اعتماد هذه الشركة؟', approve_text: 'ستتمكن {name} من استخدام المنصة.', reject_title: 'رفض هذه الشركة؟', reject_text: 'سترى الشركة السبب ويمكنها تصحيح بياناتها.', approved: 'تم اعتماد الشركة', rejected: 'تم رفض الشركة', reason_was: 'سبب الرفض: {reason}' },
});
const STATES = ['pending', 'approved', 'rejected'] as const;
const KINDS = ['commercial_registration', 'tax_certificate', 'transport_licence', 'other'] as const;

export function Companies() {
  const { f, base } = useApp(), t = useWords(words), c = useWords(common), s = useWords(companyStates), name = useName();
  const [status, setStatus] = useState<(typeof STATES)[number]>('pending'), [kind, setKind] = useState(''), [search, setSearch] = useState('');
  const list = useList('/companies', { status, kind, search });
  return (
    <Page title={t('title')} tools={<>
      <Tabs label={c('status')} className="w-0 min-w-full tab:w-auto tab:min-w-0" value={status} onChange={(v) => setStatus(v as typeof status)} options={STATES.map((x) => [x, s(x)])} />
      <SelectField label={c('kind')} value={kind} onChange={(e) => setKind(e.target.value)} empty={t('any_kind')} options={[['shipper', c('shipper')], ['carrier', c('carrier')]]} />
      <Search label={c('find_company')} value={search} onChange={setSearch} />
    </>}>
      <Table label={t('title')} list={list} rowKey={(x) => x.id} href={(x: Item<'/companies'>) => `${base}/companies/${x.id}`} empty={t('none')} columns={[
        { title: c('company'), main: true, cell: (x) => <bdi>{name(x)}</bdi> },
        { title: c('kind'), cell: (x) => <Tag>{c(x.kind)}</Tag> },
        { title: t('cr'), cell: (x) => <Code>{x.crNumber}</Code> },
        { title: t('sent'), cell: (x) => f.date(x.createdAt) },
        { title: c('status'), cell: (x) => <Tag kind={COMPANY_TAG[x.status]}>{s(x.status)}</Tag> },
      ]} />
    </Page>);
}

export function CompanyPage({ id }: { id: string }) {
  const company = useGet('/companies/{id}', { id }), me = useMe().data, t = useWords(words), c = useWords(common), name = useName(), { base } = useApp();
  const [asking, setAsking] = useState<'approve' | 'reject' | null>(null), x = company.data as CompanyData | undefined, may = !!me && can(me, 'companies');
  const done = async (word: 'approved' | 'rejected') => { await refresh('/companies', '/admin'); toast(t(word)); };
  return (
    <Page title={x ? name(x) : t('title')} back={`${base}/companies`} actions={may && x && x.status !== 'approved' && <Button look="main" icon="check" onClick={() => setAsking('approve')}>{t('approve')}</Button>}>
      <Loaded of={company}>{(x) => (
        <>
          {x.status === 'rejected' && <Notice kind="bad">{t('reason_was', { reason: x.rejectionReason ?? '' })}</Notice>}
          <CompanyFacts company={x} />
          <Documents items={x.documents} kinds={KINDS} />
          {may && x.status !== 'rejected' && <p><Button look="danger" icon="close" onClick={() => setAsking('reject')}>{t('reject')}</Button></p>}
          <Confirm title={t('approve_title')} open={asking === 'approve'} onClose={() => setAsking(null)} action={t('approve')} onConfirm={async () => { await api.post('/companies/{id}/approve', undefined, { id }); await done('approved'); }}>{t('approve_text', { name: name(x) })}</Confirm>
          <Confirm title={t('reject_title')} open={asking === 'reject'} onClose={() => setAsking(null)} action={t('reject')} danger reason={c('reason')} onConfirm={async (reason) => { await api.post('/companies/{id}/reject', { reason: reason ?? '' }, { id }); await done('rejected'); }}>{t('reject_text')}</Confirm>
        </>)}
      </Loaded>
    </Page>);
}
