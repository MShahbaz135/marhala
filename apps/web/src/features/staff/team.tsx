'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useApp, useList, useMe, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Check, Code, Confirm, Form, Page, Panel, Phone, RowActions, SelectField, Table, Tag, TextField, toast } from '@/ui';
import { Only } from './no-access';
import { roles } from './words';

const words = both({
  en: { title: 'Staff', add: 'Add a staff person', change: 'Change access', role: 'Role', access: 'May do', everything: 'Everything', nothing: 'Only look', password: 'Password', password_hint: 'At least 10 characters.', save: 'Save', saved: 'Saved', active: 'Can sign in', blocked: 'Blocked', block: 'Block', unblock: 'Unblock', block_title: 'Block this person?', block_text: '{name} is signed out and cannot sign in until unblocked.', unblock_title: 'Unblock this person?', unblock_text: '{name} can sign in again.', none: 'No staff yet.', you: 'You', admin_hint: 'A staff admin may do everything, and manages staff.',
    companies: 'Companies', companies_hint: 'Approve or reject new companies.', pricing: 'Prices', pricing_hint: 'Change margin, VAT and the price of bookings.', bookings: 'Bookings', bookings_hint: 'Work on bookings for companies.', users: 'Users', users_hint: 'Block and unblock people.', login_as: 'Sign in as others', login_as_hint: 'Open the platform as a shipper or carrier person.', reports: 'Reports', reports_hint: 'See reports and download them.', settings: 'Settings', settings_hint: 'Change the platform settings.', activity_log: 'Activity log', activity_log_hint: 'See who did what.' },
  ar: { title: 'الفريق', add: 'إضافة موظف', change: 'تغيير الصلاحيات', role: 'الدور', access: 'الصلاحيات', everything: 'كل شيء', nothing: 'اطلاع فقط', password: 'كلمة المرور', password_hint: '10 أحرف على الأقل.', save: 'حفظ', saved: 'تم الحفظ', active: 'يمكنه الدخول', blocked: 'موقوف', block: 'إيقاف', unblock: 'إلغاء الإيقاف', block_title: 'إيقاف هذا الشخص؟', block_text: 'سيتم تسجيل خروج {name} ولن يتمكن من الدخول حتى إلغاء الإيقاف.', unblock_title: 'إلغاء الإيقاف؟', unblock_text: 'سيتمكن {name} من الدخول مرة أخرى.', none: 'لا يوجد موظفون بعد.', you: 'أنت', admin_hint: 'مدير الفريق يستطيع كل شيء ويدير الموظفين.',
    companies: 'الشركات', companies_hint: 'اعتماد الشركات الجديدة أو رفضها.', pricing: 'الأسعار', pricing_hint: 'تغيير الهامش والضريبة وسعر الحجوزات.', bookings: 'الحجوزات', bookings_hint: 'العمل على الحجوزات للشركات.', users: 'المستخدمون', users_hint: 'إيقاف الأشخاص وإلغاء الإيقاف.', login_as: 'الدخول باسم الآخرين', login_as_hint: 'فتح المنصة باسم شخص من شاحن أو ناقل.', reports: 'التقارير', reports_hint: 'عرض التقارير وتنزيلها.', settings: 'الإعدادات', settings_hint: 'تغيير إعدادات المنصة.', activity_log: 'سجل النشاط', activity_log_hint: 'معرفة من فعل ماذا.' },
});
const PERMISSIONS = ['companies', 'pricing', 'bookings', 'users', 'login_as', 'reports', 'settings', 'activity_log'] as const;
type Permission = (typeof PERMISSIONS)[number];
type Staff = Item<'/admin/staff'>;

export function StaffPage() {
  const t = useWords(words);
  return <Only title={t('title')} may={(me) => me.role === 'staff_admin'}><StaffList /></Only>;
}

function StaffList() {
  const me = useMe().data, t = useWords(words), c = useWords(common), r = useWords(roles), list = useList('/admin/staff');
  const [open, setOpen] = useState<Staff | 'new' | null>(null), [blocking, setBlocking] = useState<Staff | null>(null);
  return (
    <Page title={t('title')} actions={<Button look="main" icon="plus" onClick={() => setOpen('new')}>{t('add')}</Button>}>
      <Table label={t('title')} list={list} rowKey={(u) => u.id} empty={t('none')} columns={[
        { title: c('person'), main: true, cell: (u) => <span><bdi>{u.fullName}</bdi>{u.id === me?.id && <> <Tag>{t('you')}</Tag></>}<span className="block text-small font-normal text-ink-soft"><Code>{u.email}</Code></span></span> },
        { title: c('phone'), roomy: true, cell: (u) => <Phone number={u.phone} /> },
        { title: t('role'), cell: (u) => r(u.role) },
        { title: t('access'), wide: true, cell: (u) => u.role === 'staff_admin' ? t('everything') : u.permissions.map((p) => t(p)).join('، ') || t('nothing') },
        { title: c('status'), cell: (u) => <Tag kind={u.isActive ? 'good' : 'bad'}>{t(u.isActive ? 'active' : 'blocked')}</Tag> },
        { title: '', end: true, cell: (u) => u.id !== me?.id && <RowActions><Button small icon="edit" onClick={() => setOpen(u)}>{c('edit')}</Button><Button small look="plain" onClick={() => setBlocking(u)}>{t(u.isActive ? 'block' : 'unblock')}</Button></RowActions> },
      ]} />
      <Panel title={t(open === 'new' ? 'add' : 'change')} open={!!open} onClose={() => setOpen(null)}>{open && <StaffForm person={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Panel>
      <Confirm title={t(blocking?.isActive ? 'block_title' : 'unblock_title')} open={!!blocking} onClose={() => setBlocking(null)} action={t(blocking?.isActive ? 'block' : 'unblock')} danger={blocking?.isActive}
        onConfirm={async () => { await api.patch('/admin/staff/{id}', { isActive: !blocking!.isActive }, { id: blocking!.id }); await refresh('/admin'); toast(t('saved')); }}>{t(blocking?.isActive ? 'block_text' : 'unblock_text', { name: blocking?.fullName ?? '' })}</Confirm>
    </Page>);
}

function StaffForm({ person, onDone }: { person: Staff | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), r = useWords(roles), { locale } = useApp();
  const [v, set] = useState({ fullName: '', phone: '', email: '', password: '' }), [role, setRole] = useState<'staff_admin' | 'staff_agent'>(person?.role === 'staff_admin' ? 'staff_admin' : 'staff_agent');
  const [allowed, setAllowed] = useState<Permission[]>(person?.role === 'staff_agent' ? person.permissions : []);
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    const access = { role, permissions: role === 'staff_agent' ? allowed : [] };
    if (person) await api.patch('/admin/staff/{id}', access, { id: person.id }); else await api.post('/admin/staff', { ...v, ...access, locale });
    await refresh('/admin'); toast(t('saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      {person ? <p className="font-medium"><bdi>{person.fullName}</bdi></p> : <>
        <TextField label={c('name')} {...field('fullName')} autoComplete="off" />
        <TextField label={c('phone')} {...field('phone')} ltr type="tel" autoComplete="off" />
        <TextField label={c('email')} {...field('email')} ltr type="email" autoComplete="off" />
        <TextField label={t('password')} {...field('password')} hint={t('password_hint')} ltr type="password" autoComplete="new-password" />
      </>}
      <SelectField label={t('role')} name="role" value={role} onChange={(e) => setRole(e.target.value as typeof role)} options={[['staff_agent', r('staff_agent')], ['staff_admin', r('staff_admin')]]} />
      {role === 'staff_admin' ? <p className="text-ink-soft">{t('admin_hint')}</p> : <fieldset><legend className="font-medium">{t('access')}</legend>{PERMISSIONS.map((p) => (
        <Check key={p} label={t(p)} hint={t(`${p}_hint`)} checked={allowed.includes(p)} onChange={(e) => setAllowed((a) => e.target.checked ? [...a, p] : a.filter((x) => x !== p))} />))}</fieldset>}
      <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>
    </Form>);
}
