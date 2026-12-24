'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { refresh, useAction, useApp, useMe, useWords, type Me } from '@/lib/app';
import { both, type Locale } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Form, Loaded, Notice, Page, SelectField, Sheet, TextField, toast } from '@/ui';

const words = both({
  en: { title: 'My profile', details: 'My details', language: 'Language', save: 'Save profile', saved: 'Profile saved', password: 'Password', current: 'Current password', next: 'New password', next_hint: 'At least 10 characters. Your other devices are signed out.', change: 'Change password', changed: 'Password changed', acting: 'You are using the account of another person. Their sign-in details cannot be changed.' },
  ar: { title: 'ملفي', details: 'بياناتي', language: 'اللغة', save: 'حفظ الملف', saved: 'تم حفظ الملف', password: 'كلمة المرور', current: 'كلمة المرور الحالية', next: 'كلمة المرور الجديدة', next_hint: 'عشرة أحرف على الأقل. يتم تسجيل خروج أجهزتك الأخرى.', change: 'تغيير كلمة المرور', changed: 'تم تغيير كلمة المرور', acting: 'أنت تستخدم حساب شخص آخر. لا يمكن تغيير بيانات دخوله.' },
});

export function Profile() {
  const me = useMe(), t = useWords(words);
  return <Page title={t('title')} narrow><Loaded of={me}>{(me) => me.actingAsUser ? <Notice kind="warn">{t('acting')}</Notice> : <><Details me={me} /><Password /></>}</Loaded></Page>;
}

function Details({ me }: { me: Me }) {
  const t = useWords(words), c = useWords(common), { locale } = useApp();
  const [v, set] = useState({ fullName: me.fullName, email: me.email ?? '', locale: me.locale as Locale });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    await api.patch('/profile', { fullName: v.fullName, locale: v.locale, ...(v.email.trim() && { email: v.email }) });
    await refresh('/auth/me'); toast(t('saved'));
    // The chosen language is shown at once.
    if (v.locale !== locale) location.assign(`/${v.locale}/profile`);
  });
  return (
    <Sheet title={t('details')}>
      <Form error={save.error} onSubmit={() => { void save.go(); }}>
        <TextField label={c('name')} {...field('fullName')} autoComplete="name" />
        <TextField label={c('email')} {...field('email')} ltr type="email" autoComplete="email" />
        <SelectField label={t('language')} {...field('locale')} options={[['en', 'English'], ['ar', 'العربية']]} />
        <div><Button type="submit" look="main" busy={save.busy}>{t('save')}</Button></div>
      </Form>
    </Sheet>);
}

function Password() {
  const t = useWords(words), [v, set] = useState({ current: '', next: '' });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => { await api.post('/profile/password', v); set({ current: '', next: '' }); toast(t('changed')); });
  return (
    <Sheet title={t('password')}>
      <Form error={save.error} onSubmit={() => { void save.go(); }}>
        <TextField label={t('current')} {...field('current')} ltr type="password" autoComplete="current-password" />
        <TextField label={t('next')} {...field('next')} hint={t('next_hint')} ltr type="password" autoComplete="new-password" />
        <div><Button type="submit" busy={save.busy} disabled={!v.current || !v.next}>{t('change')}</Button></div>
      </Form>
    </Sheet>);
}
