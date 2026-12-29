'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { can, refresh, useAction, useApp, useGet, useList, useMe, useName, useRights, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common, companyStates } from '@/lib/words';
import { Button, ButtonLink, Code, Confirm, Form, Loaded, Notice, Page, Panel, Search, SelectField, Sheet, Table, Tabs, Tag, TextField, toast, type IconName } from '@/ui';
import { COMPANY_PAPERS, CompanyFacts, CompanyForm, COMPANY_TAG, type CompanyData } from '@/features/company/company';
import { People } from '@/features/company/team';
import { words as companyWords } from '@/features/company/words';
import { Documents } from '@/ui-parts/documents';

const words = both({
  en: { title: 'Companies', cr: 'Registration number', sent: 'Sent on', any_kind: 'Shippers and carriers', none: 'No companies here.', approve: 'Approve', reject: 'Reject', approve_title: 'Approve this company?', approve_text: '{name} can then use the platform.', reject_title: 'Reject this company?', reject_text: 'The company sees your reason and can correct its details.', approved: 'Company approved', rejected: 'Company rejected', reason_was: 'Reason for rejection: {reason}',
    add: 'Add a company', add_text: 'The company is approved at once, and its first person can sign in.', the_company: 'Company', first_person: 'First person', save_new: 'Save company', added: 'Company added', people: 'People', work: 'Work for this company', work_text: 'Everything you do is saved under your own name.', booking: 'New booking', places: 'Places', products: 'Products', carriers: 'Its carriers', drivers: 'Drivers', vehicles: 'Vehicles' },
  ar: { title: 'الشركات', cr: 'رقم السجل', sent: 'تاريخ الإرسال', any_kind: 'الشاحنون والناقلون', none: 'لا توجد شركات هنا.', approve: 'اعتماد', reject: 'رفض', approve_title: 'اعتماد هذه الشركة؟', approve_text: 'ستتمكن {name} من استخدام المنصة.', reject_title: 'رفض هذه الشركة؟', reject_text: 'سترى الشركة السبب ويمكنها تصحيح بياناتها.', approved: 'تم اعتماد الشركة', rejected: 'تم رفض الشركة', reason_was: 'سبب الرفض: {reason}',
    add: 'إضافة شركة', add_text: 'تعتمد الشركة فورا، ويستطيع أول شخص فيها الدخول.', the_company: 'الشركة', first_person: 'أول شخص', save_new: 'حفظ الشركة', added: 'تمت إضافة الشركة', people: 'الأشخاص', work: 'العمل لصالح هذه الشركة', work_text: 'يحفظ كل ما تفعله باسمك أنت.', booking: 'حجز جديد', places: 'المواقع', products: 'المنتجات', carriers: 'ناقلوها', drivers: 'السائقون', vehicles: 'المركبات' },
});
const STATES = ['pending', 'approved', 'rejected'] as const;

export function Companies() {
  const { f, base } = useApp(), t = useWords(words), c = useWords(common), s = useWords(companyStates), name = useName();
  const [status, setStatus] = useState<(typeof STATES)[number]>('pending'), [kind, setKind] = useState(''), [search, setSearch] = useState(''), [adding, setAdding] = useState(false), rights = useRights('companies');
  const list = useList('/companies', { status, kind, search });
  return (
    <Page title={t('title')} actions={rights.write && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add')}</Button>} tools={<>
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
      <Panel title={t('add')} open={adding} onClose={() => setAdding(false)}><NewCompany /></Panel>
    </Page>);
}

/** Staff add a company with its first person, as in the sign-up, but without waiting for an approval. */
function NewCompany() {
  const { base, locale } = useApp(), t = useWords(words), c = useWords(common), w = useWords(companyWords), name = useName(), router = useRouter(), cities = useGet('/cities').data?.items ?? [];
  const [v, set] = useState({ kind: '' as '' | 'shipper' | 'carrier', nameEn: '', nameAr: '', crNumber: '', taxNumber: '', cityId: '', fullName: '', phone: '', email: '', password: '', locale });
  const field = (part: 'company' | 'user', key: keyof typeof v) => ({ name: `${part}.${key}`, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    const made = await api.post('/companies', { company: { kind: v.kind as 'shipper', nameEn: v.nameEn, nameAr: v.nameAr, crNumber: v.crNumber, ...(v.taxNumber && { taxNumber: v.taxNumber }), ...(v.cityId && { cityId: Number(v.cityId) }) }, user: { fullName: v.fullName, phone: v.phone, email: v.email, password: v.password, locale: v.locale } });
    await refresh('/companies', '/company-choices', '/admin', '/dashboard'); toast(t('added')); router.push(`${base}/companies/${made.id}`);
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <p className="-mt-1 text-ink-soft">{t('add_text')}</p>
      <h3 className="text-title font-medium">{t('the_company')}</h3>
      <SelectField label={c('kind')} {...field('company', 'kind')} options={[['shipper', c('shipper')], ['carrier', c('carrier')]]} />
      <TextField label={c('name_en')} {...field('company', 'nameEn')} dir="ltr" />
      <TextField label={c('name_ar')} {...field('company', 'nameAr')} dir="rtl" lang="ar" />
      <TextField label={w('cr')} {...field('company', 'crNumber')} ltr inputMode="numeric" />
      <TextField label={w('tax')} {...field('company', 'taxNumber')} hint={w('tax_hint')} ltr inputMode="numeric" optional />
      <SelectField label={c('city')} {...field('company', 'cityId')} options={cities.map((x) => [x.id, name(x)])} optional />
      <h3 className="border-t border-line pt-5 text-title font-medium">{t('first_person')}</h3>
      <TextField label={c('name')} {...field('user', 'fullName')} autoComplete="off" />
      <TextField label={c('phone')} {...field('user', 'phone')} ltr type="tel" autoComplete="off" />
      <TextField label={c('email')} {...field('user', 'email')} ltr type="email" autoComplete="off" />
      <TextField label={w('password')} {...field('user', 'password')} hint={w('password_hint')} ltr type="password" autoComplete="new-password" />
      <SelectField label={w('language')} {...field('user', 'locale')} options={[['en', 'English'], ['ar', 'العربية']]} />
      <Button type="submit" look="main" busy={save.busy}>{t('save_new')}</Button>
    </Form>);
}

/** What staff can do in the name of this company. Each link opens the page of the company itself. */
const WORK = {
  shipper: [['booking', 'bookings/new', 'plus', 'bookings:write'], ['places', 'places', 'place', 'places:read'], ['products', 'products', 'product', 'products:read'], ['carriers', 'carriers', 'truck', 'companies:read']],
  carrier: [['drivers', 'drivers', 'people', 'fleet:read'], ['vehicles', 'vehicles', 'truck', 'fleet:read']],
} as const satisfies Record<string, readonly (readonly [string, string, IconName, string])[]>;

export function CompanyPage({ id }: { id: string }) {
  const company = useGet('/companies/{id}', { id }), me = useMe().data, rights = useRights('companies'), t = useWords(words), c = useWords(common), w = useWords(companyWords), name = useName(), { base } = useApp();
  const [asking, setAsking] = useState<'approve' | 'reject' | null>(null), [editing, setEditing] = useState(false), [adding, setAdding] = useState(false), x = company.data as CompanyData | undefined, reload = () => refresh('/companies', '/documents');
  const work = x?.status === 'approved' && me ? WORK[x.kind].filter(([, , , need]) => can(me, need)) : [];
  const done = async (word: 'approved' | 'rejected') => { await refresh('/companies', '/company-choices', '/admin'); toast(t(word)); };
  return (
    <Page title={x ? name(x) : t('title')} back={`${base}/companies`} actions={rights.write && x && <><Button look={x.status === 'approved' ? 'main' : 'soft'} icon="edit" onClick={() => setEditing(true)}>{w('change')}</Button>{x.status !== 'approved' && <Button look="main" icon="check" onClick={() => setAsking('approve')}>{t('approve')}</Button>}</>}>
      <Loaded of={company}>{(x) => (
        <>
          {x.status === 'rejected' && <Notice kind="bad">{t('reason_was', { reason: x.rejectionReason ?? '' })}</Notice>}
          <CompanyFacts company={x} />
          {!!work.length && <Sheet title={t('work')}><p className="-mt-1 mb-4 text-ink-soft">{t('work_text')}</p><div className="flex flex-wrap gap-2">{work.map(([word, path, icon]) => <ButtonLink key={path} icon={icon} href={`${base}/${path}?company=${x.id}`}>{t(word)}</ButtonLink>)}</div></Sheet>}
          <Documents items={x.documents} kinds={COMPANY_PAPERS} onAdd={rights.write ? async (doc) => { await api.post('/companies/{id}/documents', doc, { id }); await reload(); } : undefined}
            onRemove={rights.remove ? async (documentId) => { await api.del('/companies/{id}/documents/{documentId}', { id, documentId }); await reload(); } : undefined} />
          {me && can(me, 'users:read') && <><div className="flex flex-wrap items-center justify-between gap-3 pt-2"><h2 className="text-title font-medium">{t('people')}</h2>{can(me, 'users:write') && <Button small icon="plus" onClick={() => setAdding(true)}>{w('add')}</Button>}</div><People company={id} adding={adding} onAdded={() => setAdding(false)} /></>}
          <Panel title={w('change')} open={editing} onClose={() => setEditing(false)}><CompanyForm company={x} onDone={() => setEditing(false)} /></Panel>
          {rights.remove && x.status !== 'rejected' && <p><Button look="danger" icon="close" onClick={() => setAsking('reject')}>{t('reject')}</Button></p>}
          <Confirm title={t('approve_title')} open={asking === 'approve'} onClose={() => setAsking(null)} action={t('approve')} onConfirm={async () => { await api.post('/companies/{id}/approve', undefined, { id }); await done('approved'); }}>{t('approve_text', { name: name(x) })}</Confirm>
          <Confirm title={t('reject_title')} open={asking === 'reject'} onClose={() => setAsking(null)} action={t('reject')} danger reason={c('reason')} onConfirm={async (reason) => { await api.post('/companies/{id}/reject', { reason: reason ?? '' }, { id }); await done('rejected'); }}>{t('reject_text')}</Confirm>
        </>)}
      </Loaded>
    </Page>);
}
