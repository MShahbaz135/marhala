'use client';
import { brand } from '@freight/brand';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import useSWR, { mutate } from 'swr';
import { auth } from '@/lib/api';
import { useAction, useApp, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Choice, Form, Icon, Notice, SelectField, TextField, TextLink } from '@/ui';
import { LanguageButton, Logo } from '../shell/shell';
import { Scene } from './scene';

const words = both({
  en: { sign_in: 'Sign in', login: 'Phone or email', password: 'Password', forgot: 'I forgot my password', new: 'New here?', sign_up: 'Register your company', code_title: 'Enter the code', code: '6-digit code', code_sent: 'We sent a code to your phone. It works for 2 minutes.', other: 'Use another account', local: 'Test mode: nothing is really sent. Your code is {code}.', driver: 'This is a driver account. Drivers use the phone app.',
    i_am: 'My company', ships: 'Sends goods', ships_hint: 'Book trucks and follow them live', carries: 'Has trucks', carries_hint: 'Find work and send your drivers', company_part: 'Company', person_part: 'You', name_en: 'Company name in English', name_ar: 'Company name in Arabic', cr: 'Commercial registration number', tax: 'VAT number', full_name: 'Your name', new_password: 'New password', rule: 'At least 10 characters', create: 'Send for approval', have: 'Already registered?', sent_title: 'Your company is registered', sent: 'Our team checks it now. You can sign in and add your documents.',
    reset_title: 'Set a new password', reset_hint: 'We send a code to the phone of this account.', send_code: 'Send the code', save: 'Save password', saved: 'Password saved. Sign in with it.', promise_1: 'See every truck, live, on one map.', promise_2: 'One price before you book.', promise_3: 'Every package scanned, every delivery signed.' },
  ar: { sign_in: 'تسجيل الدخول', login: 'الجوال أو البريد الإلكتروني', password: 'كلمة المرور', forgot: 'نسيت كلمة المرور', new: 'جديد هنا؟', sign_up: 'سجل شركتك', code_title: 'أدخل الرمز', code: 'رمز من 6 أرقام', code_sent: 'أرسلنا رمزا إلى جوالك. صالح لمدة دقيقتين.', other: 'استخدم حسابا آخر', local: 'وضع التجربة: لا يرسل شيء فعليا. رمزك هو {code}.', driver: 'هذا حساب سائق. يستخدم السائقون تطبيق الجوال.',
    i_am: 'شركتي', ships: 'ترسل البضائع', ships_hint: 'احجز الشاحنات وتابعها مباشرة', carries: 'تملك شاحنات', carries_hint: 'اعثر على عمل وأرسل سائقيك', company_part: 'الشركة', person_part: 'أنت', name_en: 'اسم الشركة بالإنجليزية', name_ar: 'اسم الشركة بالعربية', cr: 'رقم السجل التجاري', tax: 'الرقم الضريبي', full_name: 'اسمك', new_password: 'كلمة مرور جديدة', rule: '10 أحرف على الأقل', create: 'أرسل للموافقة', have: 'مسجل من قبل؟', sent_title: 'تم تسجيل شركتك', sent: 'يراجعها فريقنا الآن. يمكنك الدخول وإضافة مستنداتك.',
    reset_title: 'عين كلمة مرور جديدة', reset_hint: 'نرسل رمزا إلى جوال هذا الحساب.', send_code: 'أرسل الرمز', save: 'حفظ كلمة المرور', saved: 'تم حفظ كلمة المرور. سجل الدخول بها.', promise_1: 'شاهد كل شاحنة مباشرة على خريطة واحدة.', promise_2: 'سعر واحد قبل الحجز.', promise_3: 'كل طرد يمسح وكل تسليم يوقع.' },
});

const promises = ['promise_1', 'promise_2', 'promise_3'] as const;
/** The page around every form before sign-in: the form on a sheet, three promises beside it as stops of a trip, and the road behind them. */
function Door({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const { locale } = useApp(), t = useWords(words);
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] gap-4 px-4 pb-[20svh] tab:px-6 desk:pb-[14svh]">
      <Scene />
      <header className="flex items-center justify-between py-4"><span className="flex items-center gap-3"><Logo /><span className="text-heading font-semibold">{brand.name[locale]}</span></span><LanguageButton glass /></header>
      <main className={`mx-auto grid w-full items-center gap-10 self-center desk:grid-cols-[minmax(0,1fr)_auto] ${wide ? 'max-w-6xl' : 'max-w-5xl'}`}>
        {/* Each line belongs to its own row and fills it, so it always runs from the middle of one stop to the next. */}
        <ul aria-hidden className={`max-desk:hidden ${wide ? 'sticky top-24 self-start' : ''}`}>
          {promises.map((k, n) => (
            <li key={k} className="flex gap-5">
              <span className="flex w-5 shrink-0 flex-col items-center">
                <span className="grid h-9 shrink-0 place-items-center">{n ? <span className="size-5 rounded-pill border-4 border-accent bg-sheet" /> : <svg width="20" height="20"><rect width="20" height="20" rx="5" className="fill-accent" /></svg>}</span>
                {n < promises.length - 1 && <svg className="h-0 w-1 grow overflow-visible"><line x1="2" x2="2" y1="0" y2="100%" className={n ? 'stroke-route-later' : 'stroke-accent'} strokeWidth="4" strokeLinecap="round" strokeDasharray={n ? '0.1 10' : undefined} /></svg>}
              </span>
              <span className={`max-w-md text-balance text-page ${n < promises.length - 1 ? 'pb-14' : ''} ${n ? 'text-ink-soft' : 'font-medium'}`}>{t(k)}</span>
            </li>))}
        </ul>
        <section className={`rise mx-auto w-full rounded-card bg-sheet p-6 shadow-sheet tab:p-8 ${wide ? 'max-w-2xl desk:w-2xl' : 'max-w-md desk:w-md'}`}><h1 className="mb-6 text-page font-medium">{title}</h1>{children}</section>
      </main>
    </div>);
}
/** Test mode shows the code, because no SMS is really sent. */
function LocalCode({ login }: { login: string }) {
  const t = useWords(words), code = useSWR(['code', login], () => auth.localCode(login), { revalidateOnFocus: false });
  return code.data ? <Notice>{t('local', { code: code.data })}</Notice> : null;
}

export function Login() {
  const { base } = useApp(), t = useWords(words), router = useRouter(), next = useSearchParams().get('next'), [login, setLogin] = useState(''), [password, setPassword] = useState(''), [challenge, setChallenge] = useState<string | null>(null), [code, setCode] = useState('');
  const first = useAction(async () => { setChallenge((await auth.login(login, password)).challengeId); setCode(''); });
  const second = useAction(async (value: string) => {
    await auth.verify(challenge!, value);
    await mutate(() => true, undefined, { revalidate: false }); // nothing of the last person stays
    router.replace(next?.startsWith(`${base}/`) ? next : `${base}/home`);
  });
  useEffect(() => { if (code.length === 6) void second.go(code); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  if (challenge) return (
    <Door title={t('code_title')}>
      <Form error={second.error} onSubmit={() => { void second.go(code); }}>
        <p className="text-ink-soft">{t('code_sent')}</p><LocalCode key={`shown ${challenge}`} login={login} />
        <TextField key={`typed ${challenge}`} label={t('code')} name="code" ltr inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, ''))} />
        <Button type="submit" look="main" full busy={second.busy}>{t('sign_in')}</Button>
        <Button look="plain" onClick={() => { setChallenge(null); second.clear(); }}>{t('other')}</Button>
      </Form>
    </Door>);
  return (
    <Door title={t('sign_in')}>
      <Form error={first.error} onSubmit={() => { void first.go(); }}>
        <TextField label={t('login')} name="login" ltr autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} />
        <TextField label={t('password')} name="password" type="password" ltr autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" look="main" full busy={first.busy}>{t('sign_in')}</Button>
        <p className="grid justify-items-center gap-3 pt-2 text-ink-soft"><TextLink href={`${base}/forgot`}>{t('forgot')}</TextLink><span>{t('new')} <TextLink href={`${base}/sign-up`}>{t('sign_up')}</TextLink></span></p>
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
        <TextField label={c('email')} name="user.email" ltr type="email" autoComplete="email" {...put('email')} /><TextField label={t('password')} name="user.password" ltr type="password" autoComplete="new-password" hint={t('rule')} {...put('password')} />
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
        : challenge ? <Form error={save.error} onSubmit={() => { void save.go(); }}><LocalCode login={login} /><TextField label={t('code')} name="code" ltr inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value)} /><TextField label={t('new_password')} name="password" type="password" ltr autoComplete="new-password" hint={t('rule')} value={password} onChange={(e) => setPassword(e.target.value)} /><Button type="submit" look="main" full busy={save.busy}>{t('save')}</Button></Form>
          : <Form error={ask.error} onSubmit={() => { void ask.go(); }}><p className="text-ink-soft">{t('reset_hint')}</p><TextField label={t('login')} name="login" ltr autoComplete="username" autoFocus value={login} onChange={(e) => setLogin(e.target.value)} /><Button type="submit" look="main" full busy={ask.busy}>{t('send_code')}</Button><p className="text-center"><TextLink href={`${base}/login`}>{t('sign_in')}</TextLink></p></Form>}
    </Door>);
}
