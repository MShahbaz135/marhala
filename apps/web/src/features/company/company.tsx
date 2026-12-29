'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { groupOf, isAdmin, refresh, useAction, useGet, useMe, useName, useWords } from '@/lib/app';
import { common, companyStates } from '@/lib/words';
import { Button, Code, Facts, Form, Loaded, Notice, Page, Panel, Phone, SelectField, Sheet, Tag, TextField, toast } from '@/ui';
import { Documents } from '@/ui-parts/documents';
import { words } from './words';

export type CompanyData = Answer<'/companies/{id}'>;
export const COMPANY_PAPERS = ['commercial_registration', 'tax_certificate', 'transport_licence', 'other'] as const;
export const COMPANY_TAG = { pending: 'warn', approved: 'good', rejected: 'bad' } as const;

/** The facts of a company, for its own people and for staff. */
export function CompanyFacts({ company: x }: { company: CompanyData }) {
  const t = useWords(words), c = useWords(common), s = useWords(companyStates), name = useName(), cities = useGet('/cities').data?.items;
  return (
    <Sheet title={<bdi>{name(x)}</bdi>} actions={<Tag kind={COMPANY_TAG[x.status]}>{s(x.status)}</Tag>}>
      <Facts columns items={[[c('name_en'), <bdi key="e" dir="ltr">{x.nameEn}</bdi>], [c('name_ar'), <bdi key="a" dir="rtl">{x.nameAr}</bdi>], [t('cr'), <Code key="r">{x.crNumber}</Code>], [t('tax'), x.taxNumber && <Code>{x.taxNumber}</Code>], [c('city'), x.cityId ? name(cities?.find((y) => y.id === x.cityId)) : t('no_city')], [c('phone'), <Phone key="p" number={x.phone} />], [c('email'), <Code key="m">{x.email}</Code>]]} />
    </Sheet>);
}

export function Company() {
  const me = useMe().data, id = me?.company?.id, company = useGet(id ? '/companies/{id}' : null, { id: id! }), t = useWords(words), [editing, setEditing] = useState(false);
  const admin = !!me && isAdmin(me), x = company.data, reload = () => refresh('/companies', '/auth/me', '/documents');
  return (
    <Page title={t('title')} actions={admin && x && <Button look="main" icon="edit" onClick={() => setEditing(true)}>{t('change')}</Button>}>
      <Loaded of={company}>{(x) => (
        <>
          {x.status === 'pending' && <Notice kind="warn">{t('pending')}</Notice>}
          {x.status === 'rejected' && <Notice kind="bad">{t('rejected', { reason: x.rejectionReason ?? '' })} {admin && t('rejected_next')}</Notice>}
          <CompanyFacts company={x} />
          <Documents items={x.documents} kinds={COMPANY_PAPERS} onAdd={admin ? async (doc) => { await api.post('/companies/{id}/documents', doc, { id: x.id }); await reload(); } : undefined}
            onRemove={admin ? async (documentId) => { await api.del('/companies/{id}/documents/{documentId}', { id: x.id, documentId }); await reload(); } : undefined} />
          <Panel title={t('change')} open={editing} onClose={() => setEditing(false)}><CompanyForm company={x} onDone={() => setEditing(false)} /></Panel>
        </>)}
      </Loaded>
    </Page>);
}

export function CompanyForm({ company, onDone }: { company: CompanyData; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), name = useName(), cities = useGet('/cities').data?.items ?? [], me = useMe().data;
  const open = company.status !== 'approved' || (!!me && groupOf(me) === 'staff'); // after the approval only staff can change the number
  const [v, set] = useState({ nameEn: company.nameEn, nameAr: company.nameAr, crNumber: company.crNumber, phone: company.phone, email: company.email, taxNumber: company.taxNumber ?? '', cityId: String(company.cityId ?? '') });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    // A rejected company waits for approval again when something is saved, so send everything that is filled in.
    const body = { nameEn: v.nameEn, nameAr: v.nameAr, ...(open && { crNumber: v.crNumber }), phone: v.phone, email: v.email, ...(v.taxNumber && { taxNumber: v.taxNumber }), ...(v.cityId && { cityId: Number(v.cityId) }) };
    await api.patch('/companies/{id}', body, { id: company.id });
    await refresh('/companies', '/auth/me'); toast(t('saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={c('name_en')} {...field('nameEn')} dir="ltr" />
      <TextField label={c('name_ar')} {...field('nameAr')} dir="rtl" lang="ar" />
      {open && <TextField label={t('cr')} {...field('crNumber')} ltr inputMode="numeric" />}
      <TextField label={c('phone')} {...field('phone')} ltr type="tel" />
      <TextField label={c('email')} {...field('email')} ltr type="email" />
      <TextField label={t('tax')} {...field('taxNumber')} hint={t('tax_hint')} ltr inputMode="numeric" optional />
      <SelectField label={c('city')} {...field('cityId')} options={cities.map((x) => [x.id, name(x)])} optional />
      <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>
    </Form>);
}
