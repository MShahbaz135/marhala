'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useCalm, useGet, useList, useName, useRights, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Check, Confirm, Empty, Form, Loaded, Page, Panel, Problem, RowActions, Search, Table, Tabs, Tag, TextField, toast } from '@/ui';
import { ForCompany, useWork, WorkingFor } from '@/ui-parts/for-company';
import { words } from './words';

type Group = Item<'/carrier-groups'>;

export function Carriers() { const t = useWords(words); return <ForCompany kind="shipper" title={t('title')} needs={['companies:read']}><CarrierList /></ForCompany>; }
function CarrierList() {
  const work = useWork(), rights = useRights('companies'), t = useWords(words), c = useWords(common), name = useName();
  const [tab, setTab] = useState<'mine' | 'groups'>('mine'), [adding, setAdding] = useState(false), [group, setGroup] = useState<Group | 'new' | null>(null), [removing, setRemoving] = useState<Group | null>(null);
  const mine = useGet('/approved-carriers', work), groups = useGet(tab === 'groups' ? '/carrier-groups' : null, work), cities = useGet('/cities').data?.items;
  const remove = useAction(async (id: string) => { await api.del('/approved-carriers/{id}', { id, ...work }); await refresh('/approved-carriers'); toast(t('removed')); });
  const addButton = rights.write && <Button look="main" icon="plus" onClick={() => tab === 'mine' ? setAdding(true) : setGroup('new')}>{t(tab === 'mine' ? 'add' : 'add_group')}</Button>;
  const first = (text: string) => <Empty icon="truck" title={text} action={rights.write && <Button icon="plus" onClick={() => tab === 'mine' ? setAdding(true) : setGroup('new')}>{t(tab === 'mine' ? 'add' : 'add_group')}</Button>} />;
  return (
    <Page title={t('title')} actions={addButton} tools={<Tabs label={t('which')} value={tab} onChange={setTab} options={[['mine', t('mine')], ['groups', t('groups')]]} />}>
      <WorkingFor kind="shipper" />
      {tab === 'mine' ? <Table label={t('mine')} list={{ items: mine.data?.items, error: mine.error, reload: mine.mutate }} rowKey={(x) => x.id} empty={first(t('empty'))} columns={[
        { title: c('carrier'), main: true, cell: (x) => <bdi className="font-medium">{name(x)}</bdi> },
        { title: c('city'), cell: (x) => name(cities?.find((y) => y.id === x.cityId)) },
        ...(rights.remove ? [{ title: '', end: true, cell: (x: Item<'/approved-carriers'>) => <Button small look="plain" icon="trash" aria-label={t('remove_one', { name: name(x) })} onClick={() => { void remove.go(x.id); }}>{c('remove')}</Button> }] : []),
      ]} />
        : <Table label={t('groups')} list={{ items: groups.data?.items, error: groups.error, reload: groups.mutate }} rowKey={(g) => g.id} onOpen={rights.write ? setGroup : undefined} empty={first(t('empty_groups'))} columns={[
          { title: c('name'), main: true, cell: (g) => <bdi>{g.name}</bdi> },
          { title: t('title'), cell: (g) => g.carriers.length ? <span className="inline-flex flex-wrap gap-1.5">{g.carriers.map((x) => <Tag key={x.id}>{name(x)}</Tag>)}</span> : <span className="text-ink-faint">{t('no_members')}</span> },
          ...(rights.remove ? [{ title: '', end: true, cell: (g: Group) => <RowActions><Button small look="plain" icon="trash" onClick={() => setRemoving(g)}>{t('delete_group')}</Button></RowActions> }] : []),
        ]} />}
      {remove.error && <Problem error={remove.error} />}
      <Panel title={t('add')} open={adding} onClose={() => setAdding(false)}><AddCarrier mine={mine.data?.items.map((x) => x.id) ?? []} /></Panel>
      <Panel title={t(group === 'new' ? 'add_group' : 'edit_group')} open={!!group} onClose={() => setGroup(null)}>{group && <GroupForm group={group === 'new' ? null : group} onDone={() => setGroup(null)} />}</Panel>
      <Confirm title={t('delete_title')} open={!!removing} onClose={() => setRemoving(null)} action={t('delete_group')} danger onConfirm={async () => { await api.del('/carrier-groups/{id}', { id: removing!.id, ...work }); await refresh('/carrier-groups'); toast(t('group_deleted')); }}>{t('delete_text')}</Confirm>
    </Page>);
}

function AddCarrier({ mine }: { mine: string[] }) {
  const work = useWork(), t = useWords(words), c = useWords(common), name = useName(), [q, setQ] = useState(''), search = useCalm(q), list = useList('/carriers', { search });
  const add = useAction(async (id: string) => { await api.put('/approved-carriers/{id}', undefined, { id, ...work }); await refresh('/approved-carriers'); toast(t('added')); });
  return (
    <div className="grid gap-4">
      <Search label={t('search')} value={q} onChange={setQ} />
      {add.error && <p role="alert" className="text-danger">{add.error.message}</p>}
      {list.error && <Problem error={list.error} />}
      {list.items && !list.items.length && <p className="text-ink-soft">{t('none_found')}</p>}
      <ul className="grid">{list.items?.map((x) => (
        <li key={x.id} className="flex min-h-14 items-center gap-3 border-t border-line first:border-t-0"><bdi className="min-w-0 flex-1 font-medium">{name(x)}</bdi>
          {mine.includes(x.id) ? <Tag kind="good">{t('already')}</Tag> : <Button small icon="plus" aria-label={t('add_one', { name: name(x) })} onClick={() => { void add.go(x.id); }}>{c('add')}</Button>}</li>))}</ul>
      {list.more && <Button look="plain" busy={list.loadingMore} onClick={list.loadMore}>{t('more')}</Button>}
    </div>);
}

function GroupForm({ group, onDone }: { group: Group | null; onDone: () => void }) {
  const work = useWork(), t = useWords(words), name = useName(), carriers = useGet('/carriers', { limit: 100 });
  const [label, setLabel] = useState(group?.name ?? ''), [ids, setIds] = useState(() => group?.carriers.map((x) => x.id) ?? []);
  const save = useAction(async () => {
    const body = { name: label, carrierIds: ids };
    if (group) await api.patch('/carrier-groups/{id}', body, { id: group.id, ...work }); else await api.post('/carrier-groups', body, work);
    await refresh('/carrier-groups'); toast(t('group_saved')); onDone();
  });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <TextField label={t('group_name')} name="name" value={label} onChange={(e) => setLabel(e.target.value)} />
      <fieldset><legend className="mb-1 text-small text-ink-soft">{t('members')}</legend>
        <Loaded of={carriers}>{(data) => <>{data.items.map((x) => <Check key={x.id} label={name(x)} checked={ids.includes(x.id)} onChange={(e) => setIds(e.target.checked ? [...ids, x.id] : ids.filter((i) => i !== x.id))} />)}</>}</Loaded>
      </fieldset>
      <Button type="submit" look="main" busy={save.busy}>{t('save_group')}</Button>
    </Form>);
}
