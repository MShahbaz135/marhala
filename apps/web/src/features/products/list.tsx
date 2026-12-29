'use client';
import { useState } from 'react';
import { api, type Item } from '@/lib/api';
import { refresh, useAction, useApp, useCalm, useGet, useList, useName, useRights, useWords } from '@/lib/app';
import { common } from '@/lib/words';
import { Button, Code, Confirm, Empty, Form, IconButton, Money, Page, Panel, Search, SelectField, Table, Tabs, TextField, toast } from '@/ui';
import { CsvImport } from '@/ui-parts/csv-import';
import { ForCompany, useWork, WorkingFor } from '@/ui-parts/for-company';
import { fromScaled, toHalalas, toSar, toScaled } from '@/ui-parts/number';
import { units, words } from './words';

type Product = Item<'/products'>;
type Category = Item<'/product-categories'>;
const UNITS = ['piece', 'box', 'carton', 'pallet', 'bag', 'roll', 'drum'] as const;
const HEADER = ['sku', 'nameEn', 'nameAr', 'barcode', 'unitPriceSar', 'weightKg', 'unit', 'category'];
const EXAMPLE = ['PUMP-01', 'Water pump', 'مضخة مياه', '6281000000001', '485.00', '12.5', 'piece', 'Pumps'];

export function Products() { const t = useWords(words); return <ForCompany kind="shipper" title={t('title')}><ProductList /></ForCompany>; }
function ProductList() {
  const work = useWork(), rights = useRights('products'), t = useWords(words), c = useWords(common), u = useWords(units), name = useName(), { f } = useApp();
  const [q, setQ] = useState(''), [categoryId, setCategory] = useState(''), [tab, setTab] = useState<'current' | 'archived'>('current'), search = useCalm(q), [open, setOpen] = useState<Product | 'new' | 'import' | 'categories' | null>(null);
  const list = useList('/products', { ...work, search, categoryId, archived: tab === 'archived' }), categories = useGet('/product-categories', work).data?.items ?? [];
  const add = rights.write && <Button icon="plus" onClick={() => setOpen('new')}>{t('add')}</Button>;
  return (
    <Page title={t('title')} actions={<>{(rights.write || rights.remove) && <Button onClick={() => setOpen('categories')}>{t('categories')}</Button>}{rights.write && <><Button icon="upload" onClick={() => setOpen('import')}>{t('import')}</Button><Button look="main" icon="plus" onClick={() => setOpen('new')}>{t('add')}</Button></>}</>}
      tools={<><Search label={t('search')} value={q} onChange={setQ} className="w-full tab:w-80" /><SelectField label={t('category')} hideLabel className="w-full tab:w-60" value={categoryId} onChange={(e) => setCategory(e.target.value)} empty={t('all_categories')} options={categories.map((x) => [x.id, name(x)])} /><Tabs label={t('filter')} value={tab} onChange={setTab} options={[['current', t('current')], ['archived', t('archived')]]} /></>}>
      <WorkingFor kind="shipper" />
      <Table label={t('title')} list={list} rowKey={(p) => p.id} onOpen={rights.write || rights.remove ? setOpen : undefined} empty={search || categoryId ? t('empty_search') : tab === 'archived' ? t('empty_archived') : <Empty icon="product" title={t('empty')} action={add} />} columns={[
        { title: c('product'), main: true, cell: (p) => <bdi>{name(p)}</bdi> },
        { title: t('sku'), cell: (p) => <Code>{p.sku}</Code> },
        { title: t('category'), cell: (p) => { const found = categories.find((x) => x.id === p.categoryId); return found ? name(found) : '–'; } },
        { title: t('unit'), wide: true, cell: (p) => u(p.unit) },
        { title: t('weight'), wide: true, end: true, cell: (p) => p.weightGrams === null ? '–' : f.kg(p.weightGrams / 1000) },
        { title: t('price'), end: true, cell: (p) => <Money halalas={p.unitPriceHalalas} /> },
      ]} />
      <Panel title={open === 'import' ? t('import') : open === 'categories' ? t('categories') : open === 'new' ? t('add') : t('edit')} open={!!open} onClose={() => setOpen(null)}>
        {open === 'import' ? <CsvImport path="/products/import" header={HEADER} example={EXAMPLE} file="products-example.csv" onDone={() => refresh('/products', '/product-categories')} />
          : open === 'categories' ? <Categories />
          : open && <ProductForm product={open === 'new' ? null : open} categories={categories} onDone={() => setOpen(null)} />}
      </Panel>
    </Page>);
}

function ProductForm({ product, categories, onDone }: { product: Product | null; categories: Category[]; onDone: () => void }) {
  const work = useWork(), rights = useRights('products'), t = useWords(words), c = useWords(common), u = useWords(units), name = useName();
  const [v, set] = useState(() => ({
    sku: product?.sku ?? '', nameEn: product?.nameEn ?? '', nameAr: product?.nameAr ?? '', categoryId: product?.categoryId ?? '', unit: product?.unit ?? 'piece' as Product['unit'],
    unitPriceHalalas: product ? toSar(product.unitPriceHalalas) : '', weightGrams: product?.weightGrams ? fromScaled(product.weightGrams, 1000) : '', barcode: product?.barcode ?? '',
  }));
  const field = (key: keyof typeof v) => ({ name: key, value: v[key], onChange: (e: { target: { value: string } }) => set((o) => ({ ...o, [key]: e.target.value })) });
  const save = useAction(async () => {
    const body = { ...v, categoryId: v.categoryId || null, unitPriceHalalas: toHalalas(v.unitPriceHalalas || '0'), weightGrams: v.weightGrams.trim() ? toScaled(v.weightGrams, 1000) : null, barcode: v.barcode.trim() || null };
    if (product) await api.patch('/products/{id}', body, { id: product.id, ...work }); else await api.post('/products', { ...body, isActive: true }, work);
    await refresh('/products'); toast(t('saved')); onDone();
  });
  const archive = useAction(async () => { await api.patch('/products/{id}', { isActive: !product!.isActive }, { id: product!.id, ...work }); await refresh('/products'); toast(t(product!.isActive ? 'archived_done' : 'restored')); onDone(); });
  return (
    <Form error={save.error ?? archive.error} onSubmit={() => { void save.go(); }}>
      <TextField label={t('sku')} {...field('sku')} ltr />
      <TextField label={c('name_en')} {...field('nameEn')} dir="ltr" />
      <TextField label={c('name_ar')} {...field('nameAr')} dir="rtl" lang="ar" />
      <SelectField label={t('category')} {...field('categoryId')} empty={t('no_category')} options={categories.map((x) => [x.id, name(x)])} optional />
      <SelectField label={t('unit')} {...field('unit')} options={UNITS.map((x) => [x, u(x)])} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t('price_sar')} {...field('unitPriceHalalas')} ltr inputMode="decimal" />
        <TextField label={t('weight')} {...field('weightGrams')} ltr inputMode="decimal" optional />
      </div>
      <TextField label={t('barcode')} {...field('barcode')} ltr optional />
      {rights.write && <Button type="submit" look="main" busy={save.busy}>{t('save')}</Button>}
      {product && rights.remove && <Button busy={archive.busy} onClick={() => { void archive.go(); }}>{t(product.isActive ? 'archive' : 'restore')}</Button>}
    </Form>);
}

function Categories() {
  const work = useWork(), rights = useRights('products'), t = useWords(words), c = useWords(common), name = useName(), list = useGet('/product-categories', work).data?.items;
  const [editing, setEditing] = useState<string | null>(null), [v, set] = useState({ nameEn: '', nameAr: '' }), [removing, setRemoving] = useState<Category | null>(null);
  const clear = () => { setEditing(null); set({ nameEn: '', nameAr: '' }); save.clear(); };
  const save = useAction(async () => {
    if (editing) await api.patch('/product-categories/{id}', v, { id: editing, ...work }); else await api.post('/product-categories', v, work);
    await refresh('/product-categories'); toast(t('category_saved')); setEditing(null); set({ nameEn: '', nameAr: '' });
  });
  return (
    <div className="grid gap-6">
      {list && !list.length && <p className="text-ink-soft">{t('no_categories')}</p>}
      {!!list?.length && <ul className="grid">{list.map((x) => (
        <li key={x.id} className="flex items-center gap-2 border-t border-line py-2 first:border-t-0"><bdi className="min-w-0 flex-1 font-medium wrap-anywhere">{name(x)}</bdi>
          {rights.write && <IconButton icon="edit" look="plain" label={t('change_category', { name: name(x) })} onClick={() => { setEditing(x.id); set({ nameEn: x.nameEn, nameAr: x.nameAr }); }} />}
          {rights.remove && <IconButton icon="trash" look="plain" label={t('delete_category', { name: name(x) })} onClick={() => setRemoving(x)} />}</li>))}</ul>}
      {rights.write && <Form error={save.error} onSubmit={() => { void save.go(); }}>
        <TextField label={c('name_en')} name="nameEn" dir="ltr" value={v.nameEn} onChange={(e) => set({ ...v, nameEn: e.target.value })} />
        <TextField label={c('name_ar')} name="nameAr" dir="rtl" lang="ar" value={v.nameAr} onChange={(e) => set({ ...v, nameAr: e.target.value })} />
        <div className="flex flex-wrap gap-2"><Button type="submit" look="main" busy={save.busy}>{t(editing ? 'save_category' : 'add_category')}</Button>{editing && <Button look="plain" onClick={clear}>{c('cancel')}</Button>}</div>
      </Form>}
      <Confirm title={t('delete_title')} open={!!removing} onClose={() => setRemoving(null)} action={c('remove')} danger onConfirm={async () => { await api.del('/product-categories/{id}', { id: removing!.id, ...work }); await refresh('/product-categories', '/products'); if (editing === removing!.id) clear(); toast(t('category_deleted')); }}>{t('delete_text')}</Confirm>
    </div>);
}
