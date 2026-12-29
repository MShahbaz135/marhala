'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useApp, useList, useMe, useWords, type Right } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Code, Confirm, Form, Page, Panel, Phone, RowActions, SelectField, Table, Tag, TextField, Tick, toast } from '@/ui';
import { Only } from './no-access';
import { roles } from './words';

const words = both({
  en: { title: 'Staff', add: 'Add a staff person', change: 'Change access', role: 'Role', access: 'May do', everything: 'Everything', nothing: 'Nothing yet', password: 'Password', password_hint: 'At least 10 characters.', save: 'Save', saved: 'Saved', active: 'Can sign in', blocked: 'Blocked', block: 'Block', unblock: 'Unblock', block_title: 'Block this person?', block_text: '{name} is signed out and cannot sign in until unblocked.', unblock_title: 'Unblock this person?', unblock_text: '{name} can sign in again.', none: 'No staff yet.', you: 'You', admin_hint: 'A staff admin may do everything, and manages staff.',
    module: 'Part', read: 'Read', write: 'Write', delete: 'Delete', allow: '{module}: {action}', all_read: 'Read everything', all: 'Everything', clear: 'Nothing', parts: '{n} of {all} parts', changes: 'May change: {list}', access_hint: 'Tick what this person may do. Write and delete also need read, so read is ticked by itself.',
    dashboard: 'Dashboard', dashboard_hint: 'Numbers and graphs of the first page.', tracking: 'Live map', tracking_hint: 'Follow the trucks.', bookings: 'Bookings', bookings_hint: 'Write: book for a shipper, accept for a carrier. Delete: cancel.', orders: 'Orders', orders_hint: 'Write: choose the driver and vehicle.', companies: 'Companies', companies_hint: 'Write: add, change, approve. Delete: reject, remove documents and carriers.', users: 'Users', users_hint: 'Write: add people, change their role. Delete: block.', fleet: 'Drivers and vehicles', fleet_hint: 'Write: add and change. Delete: switch off, remove documents.', places: 'Places', places_hint: 'Write: add and change. Delete: remove.', products: 'Products', products_hint: 'Write: add and change. Delete: archive, delete categories.',
    pricing: 'Prices', pricing_hint: 'Write: rates, margin, VAT and the price of a booking.', invoices: 'Invoices', invoices_hint: 'See and download them.', reports: 'Reports', reports_hint: 'See and download them.', settings: 'Settings', settings_hint: 'Write: change the platform settings.', activity_log: 'Activity log', activity_log_hint: 'See who did what.', login_as: 'Sign in as others', login_as_hint: 'Write: open the platform as a shipper or carrier person.' },
  ar: { title: 'الفريق', add: 'إضافة موظف', change: 'تغيير الصلاحيات', role: 'الدور', access: 'الصلاحيات', everything: 'كل شيء', nothing: 'لا شيء بعد', password: 'كلمة المرور', password_hint: '10 أحرف على الأقل.', save: 'حفظ', saved: 'تم الحفظ', active: 'يمكنه الدخول', blocked: 'موقوف', block: 'إيقاف', unblock: 'إلغاء الإيقاف', block_title: 'إيقاف هذا الشخص؟', block_text: 'سيتم تسجيل خروج {name} ولن يتمكن من الدخول حتى إلغاء الإيقاف.', unblock_title: 'إلغاء الإيقاف؟', unblock_text: 'سيتمكن {name} من الدخول مرة أخرى.', none: 'لا يوجد موظفون بعد.', you: 'أنت', admin_hint: 'مدير الفريق يستطيع كل شيء ويدير الموظفين.',
    module: 'القسم', read: 'قراءة', write: 'كتابة', delete: 'حذف', allow: '{module}: {action}', all_read: 'قراءة كل شيء', all: 'كل شيء', clear: 'لا شيء', parts: '{n} من {all} قسما', changes: 'يمكنه تغيير: {list}', access_hint: 'حدد ما يمكن لهذا الشخص فعله. الكتابة والحذف يحتاجان إلى القراءة، لذلك تحدد القراءة تلقائيا.',
    dashboard: 'لوحة المعلومات', dashboard_hint: 'أرقام الصفحة الأولى ورسومها.', tracking: 'الخريطة المباشرة', tracking_hint: 'متابعة الشاحنات.', bookings: 'الحجوزات', bookings_hint: 'الكتابة: الحجز لشاحن والقبول لناقل. الحذف: الإلغاء.', orders: 'الطلبات', orders_hint: 'الكتابة: اختيار السائق والمركبة.', companies: 'الشركات', companies_hint: 'الكتابة: الإضافة والتعديل والاعتماد. الحذف: الرفض وحذف المستندات والناقلين.', users: 'المستخدمون', users_hint: 'الكتابة: إضافة أشخاص وتغيير أدوارهم. الحذف: الإيقاف.', fleet: 'السائقون والمركبات', fleet_hint: 'الكتابة: الإضافة والتعديل. الحذف: الإيقاف وحذف المستندات.', places: 'المواقع', places_hint: 'الكتابة: الإضافة والتعديل. الحذف: إزالة الموقع.', products: 'المنتجات', products_hint: 'الكتابة: الإضافة والتعديل. الحذف: الأرشفة وحذف الفئات.',
    pricing: 'الأسعار', pricing_hint: 'الكتابة: الأسعار والهامش والضريبة وسعر الحجز.', invoices: 'الفواتير', invoices_hint: 'عرضها وتنزيلها.', reports: 'التقارير', reports_hint: 'عرضها وتنزيلها.', settings: 'الإعدادات', settings_hint: 'الكتابة: تغيير إعدادات المنصة.', activity_log: 'سجل النشاط', activity_log_hint: 'معرفة من فعل ماذا.', login_as: 'الدخول باسم الآخرين', login_as_hint: 'الكتابة: فتح المنصة باسم شخص من شاحن أو ناقل.' },
});
type Module = Right extends `${infer M}:${string}` ? M : never;
const ACTIONS = ['read', 'write', 'delete'] as const;
const moduleOf = (r: Right) => r.split(':')[0] as Module;
/** The parts in the order of the API. Only a staff admin opens this page, and he has every right, so his own list is the full list. */
const modulesOf = (all: Right[]) => [...new Set(all.map(moduleOf))];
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
        { title: t('access'), wide: true, cell: (u) => u.role === 'staff_admin' ? t('everything') : <Summary allowed={u.permissions} all={me?.permissions ?? []} /> },
        { title: c('status'), cell: (u) => <Tag kind={u.isActive ? 'good' : 'bad'}>{t(u.isActive ? 'active' : 'blocked')}</Tag> },
        { title: '', end: true, cell: (u) => u.id !== me?.id && <RowActions><Button small icon="edit" onClick={() => setOpen(u)}>{c('edit')}</Button><Button small look="plain" onClick={() => setBlocking(u)}>{t(u.isActive ? 'block' : 'unblock')}</Button></RowActions> },
      ]} />
      <Panel title={t(open === 'new' ? 'add' : 'change')} open={!!open} onClose={() => setOpen(null)}>{open && <StaffForm person={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Panel>
      <Confirm title={t(blocking?.isActive ? 'block_title' : 'unblock_title')} open={!!blocking} onClose={() => setBlocking(null)} action={t(blocking?.isActive ? 'block' : 'unblock')} danger={blocking?.isActive}
        onConfirm={async () => { await api.patch('/admin/staff/{id}', { isActive: !blocking!.isActive }, { id: blocking!.id }); await refresh('/admin'); toast(t('saved')); }}>{t(blocking?.isActive ? 'block_text' : 'unblock_text', { name: blocking?.fullName ?? '' })}</Confirm>
    </Page>);
}

function StaffForm({ person, onDone }: { person: Staff | null; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), r = useWords(roles), { locale } = useApp(), all = useMe().data?.permissions ?? [];
  const [v, set] = useState({ fullName: '', phone: '', email: '', password: '' }), [role, setRole] = useState<'staff_admin' | 'staff_agent'>(person?.role === 'staff_admin' ? 'staff_admin' : 'staff_agent');
  const [allowed, setAllowed] = useState<Right[]>(person?.role === 'staff_agent' ? person.permissions : []);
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
      {role === 'staff_admin' ? <p className="text-ink-soft">{t('admin_hint')}</p> : <AccessTable all={all} value={allowed} onChange={setAllowed} />}
      <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>
    </Form>);
}

/** One line in the list: how many parts the person sees, and the names of the parts that can be changed. */
function Summary({ allowed, all }: { allowed: Right[]; all: Right[] }) {
  const t = useWords(words), { locale } = useApp(), changes = modulesOf(allowed.filter((r) => !r.endsWith(':read')));
  if (!allowed.length) return t('nothing');
  return <span className="block max-w-80">{t('parts', { n: modulesOf(allowed).length, all: modulesOf(all).length })}{!!changes.length && <span className="line-clamp-2 text-small text-ink-soft">{t('changes', { list: changes.map((m) => t(m)).join(locale === 'ar' ? '، ' : ', ') })}</span>}</span>;
}

/** Every part of the platform with read, write and delete. A dash means that the part has no such action. */
function AccessTable({ all, value, onChange }: { all: Right[]; value: Right[]; onChange: (v: Right[]) => void }) {
  const t = useWords(words);
  const set = (r: Right, on: boolean) => {
    const [module, action] = r.split(':') as [Module, string], read = `${module}:read` as Right;
    if (on) onChange([...new Set([...value, r, ...(all.includes(read) ? [read] : [])])]);
    else onChange(value.filter((x) => action === 'read' ? moduleOf(x) !== module : x !== r));
  };
  return (
    <fieldset className="min-w-0"><legend className="font-medium">{t('access')}</legend>
      <p className="mt-1 mb-3 text-small text-ink-soft">{t('access_hint')}</p>
      <div className="mb-2 flex flex-wrap gap-2"><Button small onClick={() => onChange(all.filter((r) => r.endsWith(':read')))}>{t('all_read')}</Button><Button small onClick={() => onChange(all)}>{t('all')}</Button><Button small look="plain" onClick={() => onChange([])}>{t('clear')}</Button></div>
      <table className="w-full">
        <thead className="sticky -top-2 z-10 bg-sheet"><tr className="text-small text-ink-soft"><th scope="col" className="py-2 text-start font-normal">{t('module')}</th>{ACTIONS.map((a) => <th key={a} scope="col" className="w-14 py-2 text-center font-normal">{t(a)}</th>)}</tr></thead>
        <tbody>{modulesOf(all).map((m) => (
          <tr key={m} className="border-t border-line"><th scope="row" className="py-2.5 pe-2 text-start font-normal"><span className="block">{t(m)}</span><span className="block text-small text-ink-faint">{t(`${m}_hint`)}</span></th>
            {ACTIONS.map((a) => { const r = `${m}:${a}` as Right; return <td key={a} className="text-center"><span className="inline-grid size-11 place-items-center">{all.includes(r) ? <Tick label={t('allow', { module: t(m), action: t(a) })} checked={value.includes(r)} onChange={(e) => set(r, e.target.checked)} /> : <span aria-hidden className="text-ink-faint">–</span>}</span></td>; })}</tr>))}</tbody>
      </table>
    </fieldset>);
}
