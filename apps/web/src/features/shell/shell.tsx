'use client';
import { brand } from '@freight/brand';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { mutate } from 'swr';
import { auth } from '@/lib/api';
import { can, Group, groupOf, isAdmin, Me, useApp, useGet, useMe, useName, useWords, type Right } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, Icon, IconName, Panel, Problem, Sheet, toast } from '@/ui';
import { Only } from '../staff/no-access';

const words = both({
  en: { home: 'Home', tracking: 'Tracking', browse: 'Find work', bookings: 'Bookings', orders: 'Orders', places: 'Places', products: 'Products', carriers: 'Carriers', invoices: 'Invoices', payments: 'Payments', reports: 'Reports', drivers: 'Drivers', vehicles: 'Vehicles', companies: 'Companies', pricing: 'Prices', users: 'Users', activity: 'Activity', settings: 'Settings', company: 'My company', team: 'Team', profile: 'My profile', staff: 'Our team', messages: 'Test messages', papers: 'Papers', menu: 'Menu', main: 'Main menu', account: 'Account', bell: 'Notifications, {n} new', sign_out: 'Sign out', skip: 'Go to the content', acting: 'You are using the account of {name}.', stop: 'Back to my account', came_back: 'You are back in your own account.' },
  ar: { home: 'الرئيسية', tracking: 'التتبع', browse: 'ابحث عن عمل', bookings: 'الحجوزات', orders: 'الطلبات', places: 'المواقع', products: 'المنتجات', carriers: 'الناقلون', invoices: 'الفواتير', payments: 'المستحقات', reports: 'التقارير', drivers: 'السائقون', vehicles: 'المركبات', companies: 'الشركات', pricing: 'الأسعار', users: 'المستخدمون', activity: 'السجل', settings: 'الإعدادات', company: 'شركتي', team: 'الفريق', profile: 'ملفي', staff: 'فريقنا', messages: 'رسائل تجريبية', papers: 'المستندات', menu: 'القائمة', main: 'القائمة الرئيسية', account: 'الحساب', bell: 'الإشعارات، {n} جديد', sign_out: 'تسجيل الخروج', skip: 'انتقل إلى المحتوى', acting: 'أنت تستخدم حساب {name}.', stop: 'العودة إلى حسابي', came_back: 'عدت إلى حسابك.' },
});
type Entry = [path: string, word: Parameters<ReturnType<typeof useWords<Extract<keyof (typeof words)['en'], string>>>>[0], icon: IconName];
const MENU: Record<Exclude<Group, 'driver'>, Entry[]> = {
  shipper: [['home', 'home', 'home'], ['tracking', 'tracking', 'map'], ['bookings', 'bookings', 'booking'], ['orders', 'orders', 'order'], ['places', 'places', 'place'], ['products', 'products', 'product'], ['carriers', 'carriers', 'truck'], ['invoices', 'invoices', 'invoice'], ['reports', 'reports', 'chart']],
  carrier: [['home', 'home', 'home'], ['tracking', 'tracking', 'map'], ['browse', 'browse', 'search'], ['bookings', 'bookings', 'booking'], ['orders', 'orders', 'order'], ['drivers', 'drivers', 'people'], ['vehicles', 'vehicles', 'truck'], ['invoices', 'payments', 'invoice'], ['reports', 'reports', 'chart']],
  staff: [['home', 'home', 'home'], ['tracking', 'tracking', 'map'], ['bookings', 'bookings', 'booking'], ['orders', 'orders', 'order'], ['companies', 'companies', 'company'], ['drivers', 'drivers', 'person'], ['vehicles', 'vehicles', 'truck'], ['places', 'places', 'place'], ['products', 'products', 'product'], ['pricing', 'pricing', 'money'], ['users', 'users', 'people'], ['reports', 'reports', 'chart']],
};
/** What staff need to see a page. The menu hides the rest, and a typed address gets one plain sentence. The API checks it again. */
const SEES: Record<string, Right> = { tracking: 'tracking:read', bookings: 'bookings:read', orders: 'orders:read', companies: 'companies:read', drivers: 'fleet:read', vehicles: 'fleet:read', papers: 'fleet:read', places: 'places:read', products: 'products:read', carriers: 'companies:read', pricing: 'pricing:read', users: 'users:read', reports: 'reports:read', invoices: 'invoices:read', settings: 'settings:read', activity: 'activity_log:read' };
const sees = (me: Me, path: string) => groupOf(me) !== 'staff' || !SEES[path] || can(me, SEES[path]);
const more = (me: Me): Entry[] => {
  const g = groupOf(me);
  if (g === 'staff') return [['invoices', 'invoices', 'invoice'], ['papers', 'papers', 'file'], ['activity', 'activity', 'log'], ...(isAdmin(me) ? [['staff', 'staff', 'key'] as Entry, ['messages', 'messages', 'message'] as Entry] : []), ['settings', 'settings', 'settings'], ['profile', 'profile', 'person']];
  return [['company', 'company', 'company'], ...(isAdmin(me) ? [['team', 'team', 'people'] as Entry] : []), ...(g === 'carrier' ? [['papers', 'papers', 'file'] as Entry] : []), ['profile', 'profile', 'person']];
};

/** `inverse` is for the brand colour behind it. */
export function Logo({ size = 34, inverse }: { size?: number; inverse?: boolean }) {
  return <svg viewBox="0 0 34 34" width={size} height={size} aria-hidden className={`shrink-0 ${inverse ? 'text-on-accent' : 'text-accent'}`}><circle cx="17" cy="17" r="17" fill="currentColor" /><path d="M9 23C14 23 12 12 17 12S20 23 25 11" fill="none" className={inverse ? 'stroke-accent' : 'stroke-on-accent'} strokeWidth="3.4" strokeLinecap="round" /></svg>;
}
/** The same page in the other language. */
export function LanguageButton({ glass, inverse }: { glass?: boolean; inverse?: boolean }) {
  const { locale } = useApp(), path = usePathname(), other = locale === 'ar' ? 'en' : 'ar';
  return <a lang={other} href={path.replace(`/${locale}`, `/${other}`)} className={`grid h-12 place-items-center rounded-pill px-5 transition-colors ${inverse ? 'bg-sheet text-ink hover:bg-ground-soft focus-visible:outline-on-accent' : glass ? 'glass hover:bg-sheet' : 'bg-control hover:bg-control-press'}`}>{other === 'ar' ? 'العربية' : 'English'}</a>;
}

/** The frame around every signed-in page: a glass column of sections, and the bell and account at the top. Pages never draw their own menu. */
export function Shell({ children }: { children: ReactNode }) {
  const { base, locale } = useApp(), t = useWords(words), name = useName(), me = useMe(), path = usePathname(), router = useRouter(), [open, setOpen] = useState(false);
  const signedOut = me.error?.status === 401;
  const own = me.data && !me.data.actingAsUser;
  useEffect(() => { if (own && auth.cameBack()) toast(t('came_back')); }, [own]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (signedOut) router.replace(`${base}/login?next=${encodeURIComponent(path)}`); }, [signedOut, router, base, path]);
  const [before, setBefore] = useState(path);
  if (before !== path) { setBefore(path); setOpen(false); }
  const news = useGet(me.data ? '/notifications/count' : null, undefined, { refreshInterval: 30_000 });

  if (me.error && !signedOut && !me.data) return <main className="grid min-h-dvh place-items-center p-6"><Sheet className="w-full max-w-lg"><Problem error={me.error} retry={() => { void me.mutate(); }} /></Sheet></main>;
  if (!me.data || signedOut) return <main className="grid min-h-dvh place-items-center"><span className="breathe"><Logo size={48} /></span></main>;
  const user = me.data, group = groupOf(user) as Exclude<Group, 'driver'>, part = path.slice(base.length + 1).split('/')[0]!, allowed = sees(user, part), full = path === `${base}/tracking` && allowed;
  const waiting = user.company && user.company.status !== 'approved';
  const menu = waiting ? [MENU[group][0]!] : MENU[group].filter(([to]) => sees(user, to)), others = more(user).filter(([to]) => sees(user, to));
  const link = ([to, word, icon]: Entry, row?: boolean) => {
    const on = path === `${base}/${to}` || path.startsWith(`${base}/${to}/`);
    return (
      <Link key={to} href={`${base}/${to}`} aria-current={on ? 'page' : undefined}
        className={row ? `flex min-h-13 items-center gap-4 rounded-control px-4 transition-colors ${on ? 'bg-ink text-on-ink' : 'hover:bg-control'}` : `grid w-19 justify-items-center gap-0.5 rounded-control px-1 py-2 text-center text-tiny transition-colors ${on ? 'bg-ink text-on-ink' : 'text-ink-soft hover:bg-control hover:text-ink'}`}>
        <Icon name={icon} size={row ? 24 : 20} />{t(word)}
      </Link>);
  };
  const leave = async () => { if (user.actingAsUser) { await auth.stopActing(); await mutate(() => true, undefined, { revalidate: true }); router.push(`${base}/users`); } else { await auth.logout().catch(() => {}); location.href = `${base}/login`; } };
  return (
    <div className={full ? '' : 'desk:ps-26'}>
      <a href="#content" className="absolute start-4 -top-20 z-50 rounded-pill bg-ink px-5 py-3 text-on-ink focus:top-4">{t('skip')}</a>
      <nav aria-label={t('main')} className="glass no-bar fixed start-3 top-22 z-20 grid max-h-[calc(100dvh-7rem)] gap-0.5 overflow-y-auto rounded-card p-1.5 max-desk:hidden">{menu.map((m) => link(m))}</nav>
      <header className={`${full ? 'pointer-events-none absolute inset-x-0 top-0' : 'relative'} z-20 flex items-center gap-3 px-4 py-4 tab:px-6 desk:ps-6 *:pointer-events-auto ${full ? '' : 'desk:-ms-24'}`}>
        <Link href={`${base}/home`} className="flex items-center gap-3 rounded-pill"><Logo /><span className="text-heading font-semibold max-tab:sr-only">{brand.name[locale]}</span></Link>
        <span className="pointer-events-none! flex-1" />
        <Link href={`${base}/notifications`} aria-label={t('bell', { n: news.data?.unread ?? 0 })} title={t('bell', { n: news.data?.unread ?? 0 })} className="glass relative grid size-12 place-items-center rounded-pill transition-colors hover:bg-sheet"><Icon name="bell" />{!!news.data?.unread && <span aria-hidden className="absolute -end-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-pill bg-accent px-1 text-tiny font-semibold text-on-accent">{Math.min(99, news.data.unread)}</span>}</Link>
        <span className="max-tab:hidden"><LanguageButton glass /></span>
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="glass flex h-12 items-center gap-3 rounded-pill ps-3 pe-4 transition-colors hover:bg-sheet"><Icon name="menu" /><span className="max-w-44 truncate max-tab:sr-only">{user.fullName}</span></button>
      </header>
      {user.actingAsUser && <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"><p className="flex flex-wrap items-center justify-center gap-3 rounded-card bg-ink py-2 ps-5 pe-2 text-on-ink shadow-glass">{t('acting', { name: user.fullName })}<Button small onClick={leave}>{t('stop')}</Button></p></div>}
      <div id="content" tabIndex={-1} className="outline-none">{allowed ? children : <Only title={t(part as 'home')} may={() => false}>{null}</Only>}</div>
      <Panel title={user.fullName} open={open} onClose={() => setOpen(false)}>
        <p className="-mt-2 mb-4 text-ink-soft">{user.company ? name(user.company) : brand.name[locale]}</p>
        <nav aria-label={t('menu')} className="grid gap-1">
          <div className="grid gap-1 desk:hidden">{menu.map((m) => link(m, true))}<hr className="my-2 border-line" /></div>
          {others.map((m) => link(m, true))}
        </nav>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4"><LanguageButton /><Button icon="exit" onClick={leave}>{t(user.actingAsUser ? 'stop' : 'sign_out')}</Button></div>
      </Panel>
    </div>);
}
