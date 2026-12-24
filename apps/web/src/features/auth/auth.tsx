'use client';
import { brand, theme } from '@freight/brand';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import useSWR, { mutate } from 'swr';
import { auth } from '@/lib/api';
import { useAction, useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Choice, CodeField, Form, Icon, Notice, PasswordField, SelectField, TextField, TextLink } from '@/ui';
import { LanguageButton, Logo } from '../shell/shell';
import { Roads } from './roads';
import './roads.css';

const words = both({
  en: { sign_in: 'Sign in', login: 'Phone or email', password: 'Password', forgot: 'I forgot my password', new: 'New here?', sign_up: 'Register your company', code_title: 'Enter the code', code: '6-digit code', code_sent: 'We sent a code to your phone. It works for 2 minutes.', other: 'Use another account', done: 'You are signed in', local: 'Test mode: nothing is really sent. Your code is {code}.', driver: 'This is a driver account. Drivers use the phone app.',
    i_am: 'My company', ships: 'Sends goods', ships_hint: 'Book trucks and follow them live', carries: 'Has trucks', carries_hint: 'Find work and send your drivers', company_part: 'Company', person_part: 'You', name_en: 'Company name in English', name_ar: 'Company name in Arabic', cr: 'Commercial registration number', tax: 'VAT number', full_name: 'Your name', new_password: 'New password', rule: 'At least 10 characters', create: 'Send for approval', have: 'Already registered?', sent_title: 'Your company is registered', sent: 'Our team checks it now. You can sign in and add your documents.',
    reset_title: 'Set a new password', reset_hint: 'We send a code to the phone of this account.', send_code: 'Send the code', save: 'Save password', saved: 'Password saved. Sign in with it.' },
  ar: { sign_in: 'تسجيل الدخول', login: 'الجوال أو البريد الإلكتروني', password: 'كلمة المرور', forgot: 'نسيت كلمة المرور', new: 'جديد هنا؟', sign_up: 'سجل شركتك', code_title: 'أدخل الرمز', code: 'رمز من 6 أرقام', code_sent: 'أرسلنا رمزا إلى جوالك. صالح لمدة دقيقتين.', other: 'استخدم حسابا آخر', done: 'تم تسجيل دخولك', local: 'وضع التجربة: لا يرسل شيء فعليا. رمزك هو {code}.', driver: 'هذا حساب سائق. يستخدم السائقون تطبيق الجوال.',
    i_am: 'شركتي', ships: 'ترسل البضائع', ships_hint: 'احجز الشاحنات وتابعها مباشرة', carries: 'تملك شاحنات', carries_hint: 'اعثر على عمل وأرسل سائقيك', company_part: 'الشركة', person_part: 'أنت', name_en: 'اسم الشركة بالإنجليزية', name_ar: 'اسم الشركة بالعربية', cr: 'رقم السجل التجاري', tax: 'الرقم الضريبي', full_name: 'اسمك', new_password: 'كلمة مرور جديدة', rule: '10 أحرف على الأقل', create: 'أرسل للموافقة', have: 'مسجل من قبل؟', sent_title: 'تم تسجيل شركتك', sent: 'يراجعها فريقنا الآن. يمكنك الدخول وإضافة مستنداتك.',
    reset_title: 'عين كلمة مرور جديدة', reset_hint: 'نرسل رمزا إلى جوال هذا الحساب.', send_code: 'أرسل الرمز', save: 'حفظ كلمة المرور', saved: 'تم حفظ كلمة المرور. سجل الدخول بها.' },
});

/** The page around every form before sign-in: the form on a card, in front of moving roads. `open` is the last moment: white opens from the card while the first page loads. */
function Door({ title, children, wide, open }: { title: string; children: ReactNode; wide?: boolean; open?: boolean }) {
  const { locale } = useApp(), t = useWords(words);
  return (
    <div className="door isolate flex min-h-dvh flex-col bg-accent tab:px-8 tab:pb-6">
      <Roads />
      <header className="flex items-center justify-between py-4 text-on-accent max-tab:px-4 tab:py-6"><span className="flex items-center gap-3"><Logo inverse /><span className="text-heading font-semibold">{brand.name[locale]}</span></span><LanguageButton inverse /></header>
      <main className={`rise w-full bg-sheet p-6 shadow-glass max-tab:mt-44 max-tab:flex-1 max-tab:rounded-t-card tab:my-auto tab:rounded-card tab:p-8 desk:ms-(--from) ${wide ? 'tab:max-w-2xl' : 'tab:max-w-md'}`}>
        <div key={title} className="step"><h1 className="mb-6 text-page font-medium">{title}</h1>{children}</div>
      </main>
      {open && <div role="status" className="open fixed inset-0 z-50 grid place-content-center justify-items-center gap-5 bg-sheet text-page font-medium"><span className="grid size-20 place-items-center rounded-pill bg-success-soft text-success"><Icon name="check" size={28} /></span>{t('done')}</div>}
    </div>);
}
/** Test mode shows the code, because no SMS is really sent. */
function LocalCode({ login }: { login: string }) {
  const t = useWords(words), code = useSWR(['code', login], () => auth.localCode(login), { revalidateOnFocus: false });
  return code.data ? <Notice>{t('local', { code: code.data })}</Notice> : null;
}

export function Login() {
  const { base } = useApp(), t = useWords(words), router = useRouter(), next = useSearchParams().get('next'), [login, setLogin] = useState(''), [password, setPassword] = useState(''), [challenge, setChallenge] = useState<string | null>(null), [code, setCode] = useState(''), [open, setOpen] = useState(false);
  const first = useAction(async () => { setChallenge((await auth.login(login, password)).challengeId); setCode(''); });
  const second = useAction(async (value: string) => {
    await auth.verify(challenge!, value);
    await mutate(() => true, undefined, { revalidate: false }); // nothing of the last person stays
    const to = next?.startsWith(`${base}/`) ? next : `${base}/home`;
    router.prefetch(to); setOpen(true);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((done) => { setTimeout(done, theme.motion.slow); }); // the page loads while the card opens
    router.replace(to);
  });
  useEffect(() => { if (code.length === 6) void second.go(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  if (challenge) return (
    <Door title={t('code_title')} open={open}>
      <Form error={second.error} onSubmit={() => { void second.go(code); }}>
        <p className="text-ink-soft">{t('code_sent')}</p><LocalCode key={`shown ${challenge}`} login={login} />
        <CodeField key={`typed ${challenge}`} label={t('code')} name="code" autoFocus value={code} onChange={setCode} />
        <Button type="submit" look="main" full busy={second.busy}>{t('sign_in')}</Button>
        <Button look="plain" onClick={() => { setChallenge(null); second.clear(); }}>{t('other')}</Button>
      </Form>
    </Door>);
  return (
    <Door title={t('sign_in')}>
      <Form error={first.error} onSubmit={() => { void first.go(); }}>
        <TextField label={t('login')} name="login" ltr autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} />
        <div className="relative">
          <PasswordField label={t('password')} name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <TextLink href={`${base}/forgot`} className="absolute end-0 -top-1 py-1 text-small">{t('forgot')}</TextLink>{/* after the field, so Tab goes from the phone to the password */}
        </div>
        <Button type="submit" look="main" full busy={first.busy}>{t('sign_in')}</Button>
        <p className="text-center text-ink-soft">{t('new')} <TextLink href={`${base}/sign-up`}>{t('sign_up')}</TextLink></p>
      </Form>
    </Door>);
}

export function SignUp() {
  const { base, locale } = useApp(), t = useWords(words), c = useWords(common), cities = useSWR('open-cities', auth.cities, { revalidateOnFocus: false });
  const [kind, setKind] = useState<'shipper' | 'carrier'>('shipper'), [v, set] = useState({ nameEn: '', nameAr: '', crNumber: '', taxNumber: '', cityId: '', fullName: '', phone: '', email: '', password: '' }), [done, setDone] = useState(false);
  const put = (k: keyof typeof v) => ({ value: v[k], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [k]: e.target.value })) });
  const send = useAction(async () => {
    await auth.signUp({ company: { kind, nameEn: v.nameEn, nameAr: v.nameAr, crNumber: v.crNumber, ...(v.taxNumber && { taxNumber: v.taxNumber }), ...(v.cityId && { cityId: Number(v.cityId) }) }, user: { fullName: v.fullName, phone: v.phone, email: v.email, password: v.password, locale } });
    setDone(true); scrollTo(0, 0);
  });
  if (done) return <Door title={t('sent_title')}><div className="grid gap-5"><p className="flex items-start gap-3"><Icon name="check" className="mt-0.5 text-success" />{t('sent')}</p><Button look="main" full onClick={() => { location.href = `${base}/login`; }}>{t('sign_in')}</Button></div></Door>;
  return (
    <Door title={t('sign_up')} wide>
      <Form error={send.error} onSubmit={() => { void send.go(); }} className="grid gap-5 tab:grid-cols-2">
        <fieldset className="grid gap-2 tab:col-span-2 tab:grid-cols-2"><legend className="mb-2 text-small text-ink-soft">{t('i_am')}</legend>
          <Choice name="kind" value="shipper" checked={kind === 'shipper'} onChange={() => setKind('shipper')} title={t('ships')}>{t('ships_hint')}</Choice>
          <Choice name="kind" value="carrier" checked={kind === 'carrier'} onChange={() => setKind('carrier')} title={t('carries')}>{t('carries_hint')}</Choice>
        </fieldset>
        <h2 className="pt-2 text-title font-medium tab:col-span-2">{t('company_part')}</h2>
        <TextField label={t('name_en')} name="company.nameEn" ltr {...put('nameEn')} /><TextField label={t('name_ar')} name="company.nameAr" dir="rtl" {...put('nameAr')} />
        <TextField label={t('cr')} name="company.crNumber" ltr inputMode="numeric" {...put('crNumber')} /><TextField label={t('tax')} name="company.taxNumber" optional ltr inputMode="numeric" {...put('taxNumber')} />
        <SelectField label={c('city')} name="company.cityId" options={cities.data?.items.map((x) => [x.id, locale === 'ar' ? x.nameAr : x.nameEn] as const) ?? []} {...put('cityId')} />
        <h2 className="pt-2 text-title font-medium tab:col-span-2">{t('person_part')}</h2>
        <TextField label={t('full_name')} name="user.fullName" autoComplete="name" {...put('fullName')} /><TextField label={c('phone')} name="user.phone" ltr type="tel" autoComplete="tel" placeholder="05x xxx xxxx" {...put('phone')} />
        <TextField label={c('email')} name="user.email" ltr type="email" autoComplete="email" {...put('email')} /><PasswordField label={t('password')} name="user.password" autoComplete="new-password" hint={t('rule')} {...put('password')} />
        <div className="grid gap-3 pt-2 tab:col-span-2"><Button type="submit" look="main" full busy={send.busy}>{t('create')}</Button><p className="text-center text-ink-soft">{t('have')} <TextLink href={`${base}/login`}>{t('sign_in')}</TextLink></p></div>
      </Form>
    </Door>);
}

export function Forgot() {
  const { base } = useApp(), t = useWords(words), [login, setLogin] = useState(''), [challenge, setChallenge] = useState<string | null>(null), [code, setCode] = useState(''), [password, setPassword] = useState(''), [done, setDone] = useState(false);
  const ask = useAction(async () => setChallenge((await auth.forgot(login)).challengeId)), save = useAction(async () => { await auth.reset(challenge!, code, password); setDone(true); });
  return (
    <Door title={t('reset_title')}>
      {done ? <div className="grid gap-5"><Notice kind="good">{t('saved')}</Notice><Button look="main" full onClick={() => { location.href = `${base}/login`; }}>{t('sign_in')}</Button></div>
        : challenge ? <Form error={save.error} onSubmit={() => { void save.go(); }}><LocalCode login={login} /><CodeField label={t('code')} name="code" autoFocus value={code} onChange={setCode} /><PasswordField label={t('new_password')} name="password" autoComplete="new-password" hint={t('rule')} value={password} onChange={(e) => setPassword(e.target.value)} /><Button type="submit" look="main" full busy={save.busy}>{t('save')}</Button></Form>
          : <Form error={ask.error} onSubmit={() => { void ask.go(); }}><p className="text-ink-soft">{t('reset_hint')}</p><TextField label={t('login')} name="login" ltr autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} /><Button type="submit" look="main" full busy={ask.busy}>{t('send_code')}</Button><p className="text-center"><TextLink href={`${base}/login`}>{t('sign_in')}</TextLink></p></Form>}
    </Door>);
}
