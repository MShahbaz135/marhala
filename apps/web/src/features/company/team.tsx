'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useApp, useGet, useMe, useRights, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Code, Form, Page, Panel, Phone, SelectField, Table, Tag, TextField, toast } from '@/ui';
import { words } from './words';

type Person = Item<'/companies/{id}/members'>;

export function Team() {
  const id = useMe().data?.company?.id, t = useWords(words), [adding, setAdding] = useState(false);
  return <Page title={t('team')} actions={id && <Button look="main" icon="plus" onClick={() => setAdding(true)}>{t('add')}</Button>}>{id && <People company={id} adding={adding} onAdded={() => setAdding(false)} />}</Page>;
}

/** The people of one company, for its admin and for staff. */
export function People({ company: id, adding, onAdded }: { company: string; adding: boolean; onAdded: () => void }) {
  const me = useMe().data, rights = useRights('users'), members = useGet('/companies/{id}/members', { id }), t = useWords(words), c = useWords(common), [editing, setOpen] = useState<Person | null>(null);
  const role = (p: Person) => t(p.role.endsWith('_admin') ? 'admin' : 'member'), open = adding ? 'new' : editing, close = () => { setOpen(null); if (adding) onAdded(); };
  return (
    <>
      <Table label={t('team')} list={{ items: members.data?.items, error: members.error, reload: members.mutate }} rowKey={(p) => p.id} empty="–" columns={[
        { title: c('name'), main: true, cell: (p) => <span className="inline-flex items-center gap-2"><bdi>{p.fullName}</bdi>{p.id === me?.id && <Tag kind="accent">{t('you')}</Tag>}</span> },
        { title: c('phone'), cell: (p) => <Phone number={p.phone} /> },
        { title: c('email'), wide: true, cell: (p) => p.email ? <Code>{p.email}</Code> : '–' },
        { title: t('role'), cell: (p) => role(p) },
        { title: c('status'), cell: (p) => <Tag kind={p.isActive ? 'good' : 'bad'}>{t(p.isActive ? 'active' : 'blocked')}</Tag> },
        // Nobody changes their own role or blocks themselves.
        ...(rights.write || rights.remove ? [{ title: '', end: true, cell: (p: Person) => p.id !== me?.id && <Button small look="plain" icon="edit" aria-label={t('edit', { name: p.fullName })} onClick={() => setOpen(p)}>{c('edit')}</Button> }] : []),
      ]} />
      <Panel title={open === 'new' ? t('add') : open ? t('edit', { name: open.fullName }) : ''} open={!!open} onClose={close}>
        {open === 'new' ? <NewPerson company={id} onDone={close} /> : open && <EditPerson company={id} person={open} onDone={close} />}
      </Panel>
    </>);
}

function NewPerson({ company, onDone }: { company: string; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), { locale } = useApp();
  const [v, set] = useState({ fullName: '', phone: '', email: '', password: '', role: 'member' as 'admin' | 'member', locale });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => { await api.post('/companies/{id}/members', v, { id: company }); await refresh('/companies'); toast(t('person_saved')); onDone(); });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={c('name')} {...field('fullName')} />
      <TextField label={c('phone')} {...field('phone')} ltr type="tel" />
      <TextField label={c('email')} {...field('email')} ltr type="email" />
      <TextField label={t('password')} {...field('password')} hint={t('password_hint')} ltr type="password" autoComplete="new-password" />
      <SelectField label={t('role')} {...field('role')} hint={t('role_hint')} options={[['member', t('member')], ['admin', t('admin')]]} />
      <SelectField label={t('language')} {...field('locale')} options={[['en', 'English'], ['ar', 'العربية']]} />
      <Button type="submit" look="main" busy={save.busy}>{t('save_person')}</Button>
    </Form>);
}

function EditPerson({ company, person, onDone }: { company: string; person: Person; onDone: () => void }) {
  const t = useWords(words), rights = useRights('users'), [role, setRole] = useState<'admin' | 'member'>(person.role.endsWith('_admin') ? 'admin' : 'member');
  const change = useAction(async (edit: { role?: 'admin' | 'member'; isActive?: boolean }) => {
    await api.patch('/companies/{id}/members/{userId}', edit, { id: company, userId: person.id });
    await refresh('/companies'); toast(t(edit.isActive === undefined ? 'person_saved' : edit.isActive ? 'unblocked_done' : 'blocked_done')); onDone();
  });
  return (
    <Form error={change.error} onSubmit={() => { void change.go({ role }); }}>
      {rights.write && <><SelectField label={t('role')} name="role" value={role} onChange={(e) => setRole(e.target.value as 'admin')} hint={t('role_hint')} options={[['member', t('member')], ['admin', t('admin')]]} />
        <Button type="submit" look="main" busy={change.busy}>{t('save_person')}</Button></>}
      {rights.remove && <Button look={person.isActive ? 'danger' : 'soft'} onClick={() => { void change.go({ isActive: !person.isActive }); }}>{t(person.isActive ? 'block' : 'unblock')}</Button>}
    </Form>);
}
