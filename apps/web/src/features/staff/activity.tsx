'use client';
import { useState } from 'react';
import { can, useApp, useGet, useList, useName, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Page, SelectField, Table, TextLink } from '@/ui';
import { Only } from './no-access';

const words = both({
  en: { title: 'Activity', what: 'What happened', when: 'When', record: 'Kind of record', all: 'All records', none: 'Nothing here yet.', see: 'See it',
    user: 'People', company: 'Companies', booking: 'Bookings', order: 'Orders', delivery_rate: 'City rates', price_settings: 'Margin and VAT', settings: 'Settings',
    staff_added: '{who} added a staff person.', staff_changed: '{who} changed the access of a staff person.', user_blocked: '{who} blocked a person.', user_unblocked: '{who} unblocked a person.', profile_changed: '{who} changed their profile.', password_changed: '{who} changed their password.', password_reset: '{who} set a new password.', login_as: '{who} signed in as another person.', return_priced: '{who} set the price of a return: {amount}.', settings_changed: '{who} changed the settings.', booking_priced: '{who} set the price of a booking: {amount} per vehicle.', booking_cancelled: '{who} cancelled a booking.', price_settings_changed: '{who} changed margin, VAT or the pay per stop.', rate_changed: '{who} set the rate {route} to {amount}.', company_approved: '{who} approved a company.', company_rejected: '{who} rejected a company.', other: '{who}: {action}', reason: 'Reason: {reason}' },
  ar: { title: 'النشاط', what: 'ماذا حدث', when: 'متى', record: 'نوع السجل', all: 'كل السجلات', none: 'لا يوجد شيء بعد.', see: 'عرض',
    user: 'الأشخاص', company: 'الشركات', booking: 'الحجوزات', order: 'الطلبات', delivery_rate: 'أسعار المدن', price_settings: 'الهامش والضريبة', settings: 'الإعدادات',
    staff_added: 'أضاف {who} موظفا.', staff_changed: 'غير {who} صلاحيات موظف.', user_blocked: 'أوقف {who} شخصا.', user_unblocked: 'ألغى {who} إيقاف شخص.', profile_changed: 'غير {who} ملفه الشخصي.', password_changed: 'غير {who} كلمة المرور.', password_reset: 'عين {who} كلمة مرور جديدة.', login_as: 'دخل {who} باسم شخص آخر.', return_priced: 'حدد {who} سعر الإرجاع: {amount}.', settings_changed: 'غير {who} الإعدادات.', booking_priced: 'حدد {who} سعر حجز: {amount} لكل مركبة.', booking_cancelled: 'ألغى {who} حجزا.', price_settings_changed: 'غير {who} الهامش أو الضريبة أو أجرة التوقف.', rate_changed: 'حدد {who} سعر {route} بمبلغ {amount}.', company_approved: 'اعتمد {who} شركة.', company_rejected: 'رفض {who} شركة.', other: '{who}: {action}', reason: 'السبب: {reason}' },
});
const ENTITIES = ['user', 'company', 'booking', 'order', 'delivery_rate', 'price_settings', 'settings'] as const;
const PAGES: Record<string, string> = { company: 'companies', booking: 'bookings', order: 'orders' };
/** These are about the same person who did it. */
const OWN = new Set(['profile_changed', 'password_changed', 'password_reset']);
type Entry = { action: string; actorName: string | null; entity: string; entityId: string; subject: { nameEn: string; nameAr: string } | null; data: unknown };

export function ActivityPage() {
  const t = useWords(words);
  return <Only title={t('title')} may={(me) => can(me, 'activity_log')}><Activity /></Only>;
}

function Activity() {
  const { f, base } = useApp(), t = useWords(words), c = useWords(common), name = useName(), cities = useGet('/cities').data?.items ?? [];
  const [entity, setEntity] = useState(''), list = useList('/admin/activity-log', { entity });
  const sentence = (a: Entry) => {
    const data = (a.data ?? {}) as { amountHalalas?: number; carrierHalalas?: number; ratePerVehicle?: number };
    const money = data.amountHalalas ?? data.carrierHalalas ?? data.ratePerVehicle;
    const route = a.entity === 'delivery_rate' ? a.entityId.split('-').map((id) => { const x = cities.find((y) => String(y.id) === id); return x ? name(x) : id; }).join(' – ') : '';
    const key = (a.action in words.en ? a.action : 'other') as 'other';
    return t(key, { who: a.actorName ?? '–', amount: money === undefined ? '' : f.money(money), route, action: a.action });
  };
  const reason = (a: Entry) => (a.data as { reason?: string } | null)?.reason;
  return (
    <Page title={t('title')} tools={<SelectField label={t('record')} className="w-full tab:w-72" value={entity} onChange={(e) => setEntity(e.target.value)} empty={t('all')} options={ENTITIES.map((x) => [x, t(x)])} />}>
      <Table label={t('title')} list={list} rowKey={(a) => a.id} empty={t('none')} columns={[
        { title: t('what'), main: true, cell: (a) => <span>{sentence(a)}{a.subject && !OWN.has(a.action) && <span className="block font-normal"><bdi>{name(a.subject)}</bdi></span>}{reason(a) && <span className="block text-small font-normal text-ink-soft">{t('reason', { reason: reason(a)! })}</span>}</span> },
        { title: t('record'), cell: (a) => PAGES[a.entity] ? <TextLink href={`${base}/${PAGES[a.entity]}/${a.entityId}`}>{t('see')}<span className="sr-only"> {c(a.entity as 'company')}</span></TextLink> : ENTITIES.includes(a.entity as 'user') ? t(a.entity as 'user') : a.entity },
        { title: t('when'), end: true, cell: (a) => f.when(a.createdAt) },
      ]} />
    </Page>);
}
