'use client';
import { groupOf, useApp, useGet, useMe, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Code, Empty, Loaded, Page, Sheet, TextLink } from '@/ui';
import { docKinds, type DocKind } from '@/ui-parts/documents';
import { Expiry } from '@/ui-parts/expiry';

const words = both({
  en: { title: 'Papers', expired: 'Expired', soon: 'Soon', none: 'Every paper is in order. Nothing expires soon.' },
  ar: { title: 'المستندات', expired: 'منتهية', soon: 'تنتهي قريبا', none: 'كل المستندات سليمة. لا شيء ينتهي قريبا.' },
});

export function Papers() {
  const { base } = useApp(), t = useWords(words), c = useWords(common), k = useWords(docKinds), me = useMe().data, list = useGet('/documents/expiring');
  const staff = !!me && groupOf(me) === 'staff';
  const href = (d: { ownerType: string; ownerId: string }) => d.ownerType === 'company' ? `${base}/${staff ? `companies/${d.ownerId}` : 'company'}` : `${base}/${d.ownerType}s/${d.ownerId}`;
  return (
    <Page title={t('title')}>
      <Loaded of={list}>{({ items }) => items.length ? (
        <>{([['expired', true], ['soon', false]] as const).map(([group, expired]) => {
          const rows = items.filter((d) => d.expired === expired);
          return rows.length ? (
            <Sheet key={group} title={t(group)}>
              <ul>{rows.map((d, n) => (
                <li key={n} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
                  <span className="min-w-0 flex-1 basis-56"><TextLink href={href(d)} className="inline-flex min-h-11 items-center">{d.ownerType === 'vehicle' ? <Code>{d.ownerName}</Code> : <bdi>{d.ownerName}</bdi>}</TextLink>
                    <span className="block text-small text-ink-soft">{d.ownerType === 'company' ? c('company') : c(d.ownerType)}{staff && d.ownerType !== 'company' && <> · <bdi>{d.companyName}</bdi></>}</span></span>
                  <span>{k(d.kind as DocKind)}</span><Expiry date={d.expiresOn} days={400} />
                </li>))}</ul>
            </Sheet>) : null;
        })}</>) : <Sheet><Empty icon="check" title={t('none')} /></Sheet>}
      </Loaded>
    </Page>);
}
