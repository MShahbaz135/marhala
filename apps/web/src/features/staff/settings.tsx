'use client';
import { useState } from 'react';
import { api, type Answer } from '@/lib/api';
import { can, refresh, useAction, useGet, useMe, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, Form, Loaded, Notice, Page, Sheet, TextField, toast } from '@/ui';
import { toNumber } from '@/ui-parts/number';

const words = both({
  en: { title: 'Settings', trips: 'Trips and papers', support: 'Support contact', attempts: 'Delivery tries before a return', attempts_hint: 'From 1 to 5.', inner: 'Arrival circle', inner_hint: 'A driver inside it has arrived. 50 to 10,000.', outer: 'Near circle', outer_hint: 'A driver inside it is near. Larger than the arrival circle.', meters: 'm', days: 'days', alert: 'Warn before a paper expires', alert_hint: 'From 1 to 180.', phone: 'Phone', email: 'Email', save: 'Save settings', saved: 'Settings saved', look: 'You may look at the settings, not change them.' },
  ar: { title: 'الإعدادات', trips: 'الرحلات والمستندات', support: 'التواصل مع الدعم', attempts: 'محاولات التسليم قبل الإرجاع', attempts_hint: 'من 1 إلى 5.', inner: 'دائرة الوصول', inner_hint: 'السائق داخلها قد وصل. من 50 إلى 10,000.', outer: 'دائرة الاقتراب', outer_hint: 'السائق داخلها قريب. أكبر من دائرة الوصول.', meters: 'م', days: 'يوم', alert: 'التنبيه قبل انتهاء المستند', alert_hint: 'من 1 إلى 180.', phone: 'الجوال', email: 'البريد الإلكتروني', save: 'حفظ الإعدادات', saved: 'تم حفظ الإعدادات', look: 'يمكنك الاطلاع على الإعدادات دون تغييرها.' },
});
type Settings = Answer<'/settings'>;

export function SettingsPage() {
  const t = useWords(words), settings = useGet('/settings'), me = useMe().data;
  return (
    <Page title={t('title')} narrow>
      <Loaded of={settings}>{(x) => <SettingsForm settings={x} may={!!me && can(me, 'settings:write')} />}</Loaded>
    </Page>);
}

function SettingsForm({ settings, may }: { settings: Settings; may: boolean }) {
  const t = useWords(words);
  const [v, set] = useState({ maxAttempts: String(settings.maxAttempts), innerRadiusM: String(settings.innerRadiusM), outerRadiusM: String(settings.outerRadiusM), documentAlertDays: String(settings.documentAlertDays), supportPhone: settings.supportPhone, supportEmail: settings.supportEmail });
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], readOnly: !may, ltr: true, onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    await api.patch('/settings', { maxAttempts: toNumber(v.maxAttempts), innerRadiusM: toNumber(v.innerRadiusM), outerRadiusM: toNumber(v.outerRadiusM), documentAlertDays: toNumber(v.documentAlertDays), supportPhone: v.supportPhone, supportEmail: v.supportEmail });
    await refresh('/settings', '/support'); toast(t('saved'));
  });
  return (
    <>
      {!may && <Notice kind="info">{t('look')}</Notice>}
      <Form error={save.error} onSubmit={() => { if (may) void save.go(); }}>
        <Sheet title={t('trips')}><div className="grid gap-4">
          <TextField label={t('attempts')} hint={t('attempts_hint')} inputMode="numeric" {...field('maxAttempts')} />
          <TextField label={t('inner')} hint={t('inner_hint')} unit={t('meters')} inputMode="numeric" {...field('innerRadiusM')} />
          <TextField label={t('outer')} hint={t('outer_hint')} unit={t('meters')} inputMode="numeric" {...field('outerRadiusM')} />
          <TextField label={t('alert')} hint={t('alert_hint')} unit={t('days')} inputMode="numeric" {...field('documentAlertDays')} />
        </div></Sheet>
        <Sheet title={t('support')}><div className="grid gap-4">
          <TextField label={t('phone')} type="tel" {...field('supportPhone')} optional />
          <TextField label={t('email')} type="email" {...field('supportEmail')} optional />
        </div></Sheet>
        {may && <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>}
      </Form>
    </>);
}
