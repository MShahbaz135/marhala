'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import type { Item } from '@/lib/api';
import { can, groupOf, useApp, useGet, useMe, useName, useWords, type Right } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button, Combo, Empty, Loaded, Notice, Page, Sheet } from '@/ui';

const words = both({
  en: { shipper: 'Shipper', carrier: 'Carrier', ask_shipper: 'Which shipper do you work for? Type a part of the name.', ask_carrier: 'Which carrier do you work for? Type a part of the name.', now: 'You work for {name}.', other: 'Choose another company', not_allowed: 'You may not do this. Ask a staff admin.' },
  ar: { shipper: 'الشاحن', carrier: 'الناقل', ask_shipper: 'لأي شاحن تعمل؟ اكتب جزءا من الاسم.', ask_carrier: 'لأي ناقل تعمل؟ اكتب جزءا من الاسم.', now: 'أنت تعمل لصالح {name}.', other: 'اختر شركة أخرى', not_allowed: 'لا تملك صلاحية هذا الإجراء. اطلبها من مدير الفريق.' },
});
export type Kind = 'shipper' | 'carrier';
export type Chosen = { id: string; text: string };
/** Goes with every request. Staff say which company they work for, and customers always work for their own. */
export type Work = { companyId?: string };
const Context = createContext<Work>({});
/** `api.post('/products', body, work)`: empty for a shipper or carrier. */
export const useWork = () => useContext(Context);

/** One approved company, found by typing. */
export function CompanyField({ kind, value, onChange, label, name = 'companyId', hideLabel, className }: { kind: Kind; value: Chosen | null; onChange: (c: Chosen | null) => void; label?: string; name?: string; hideLabel?: boolean; className?: string }) {
  const t = useWords(words), nameOf = useName();
  return <Combo path="/company-choices" params={{ kind }} label={label ?? t(kind)} name={name} hideLabel={hideLabel} className={className} value={value} text={(c: Item<'/company-choices'>) => nameOf(c)} onChange={(c) => onChange(c && { id: c.id, text: nameOf(c) })} />;
}
/** The company in the address, `?company=…`, so that Back, a reload and a link keep it. */
export function useCompanyInAddress(kind: Kind) {
  const id = useSearchParams().get('company'), router = useRouter(), path = usePathname(), name = useName();
  const answer = useGet(id ? '/company-choices' : null, { id, kind, limit: 1 }), found = answer.data?.items[0];
  const set = (c: Chosen | null) => router.replace(c ? `${path}?company=${c.id}` : path);
  return { id, answer, chosen: id && found?.id === id ? { id, text: name(found) } : null, set };
}

/**
 * Around a page of a shipper or carrier that staff can open too. Customers see the page at once.
 * Staff first choose the company, and then see the same page with one line that says who they work for.
 */
export function ForCompany({ kind, title, back, needs, children }: { kind: Kind; title: string; back?: string; needs?: Right[]; children: ReactNode }) {
  const me = useMe().data;
  if (!me) return null;
  if (groupOf(me) !== 'staff') return children;
  return <Choose {...{ kind, title, back, needs }}>{children}</Choose>;
}
function Choose({ kind, title, back, needs, children }: { kind: Kind; title: string; back?: string; needs?: Right[]; children: ReactNode }) {
  const me = useMe().data!, t = useWords(words), { id, answer, chosen, set } = useCompanyInAddress(kind);
  if (needs && !can(me, ...needs)) return <Page title={title} back={back}><Sheet><Empty icon="info" title={t('not_allowed')} /></Sheet></Page>;
  if (id && !answer.data) return <Page title={title} back={back}><Loaded of={answer}>{() => null}</Loaded></Page>;
  if (!chosen) return <Page title={title} back={back} narrow><Sheet className="min-h-80"><p className="mb-4 text-ink-soft">{t(`ask_${kind}`)}</p><CompanyField kind={kind} value={null} onChange={set} /></Sheet></Page>;
  // The key starts the page again for another company, so nothing of the first one stays in a form.
  return <Context value={{ companyId: chosen.id }} key={chosen.id}>{children}</Context>;
}
/** The line under the title that says for whom staff work. Customers never see it. */
export function WorkingFor({ kind }: { kind: Kind }) {
  const me = useMe().data;
  return me && groupOf(me) === 'staff' ? <Line kind={kind} /> : null;
}
function Line({ kind }: { kind: Kind }) {
  const t = useWords(words), { chosen, set } = useCompanyInAddress(kind);
  return chosen && <Notice action={<Button small onClick={() => set(null)}>{t('other')}</Button>}>{t('now', { name: chosen.text })}</Notice>;
}
/** A link to a page that keeps the company. */
export function useWorkLink() { const { base } = useApp(), { companyId } = useWork(); return (path: string) => `${base}/${path}${companyId ? `${path.includes('?') ? '&' : '?'}company=${companyId}` : ''}`; }
