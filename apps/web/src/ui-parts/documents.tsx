'use client';
import { useState } from 'react';
import { openFile } from '@/lib/api';
import { useAction, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Button, Confirm, FileField, Form, Panel, SelectField, Sheet, TextField, toast } from '@/ui';
import { Expiry } from './expiry';

export const docKinds = both({
  en: { driving_licence: 'Driving licence', id_card: 'ID card', registration: 'Vehicle registration', insurance: 'Insurance', periodic_inspection: 'Periodic inspection', commercial_registration: 'Commercial registration', tax_certificate: 'Tax certificate', transport_licence: 'Transport licence', other: 'Other document' },
  ar: { driving_licence: 'رخصة القيادة', id_card: 'بطاقة الهوية', registration: 'استمارة المركبة', insurance: 'التأمين', periodic_inspection: 'الفحص الدوري', commercial_registration: 'السجل التجاري', tax_certificate: 'شهادة الضريبة', transport_licence: 'ترخيص النقل', other: 'مستند آخر' },
});
export type DocKind = keyof (typeof docKinds)['en'];
const words = both({
  en: { title: 'Documents', add: 'Add a document', none: 'No documents yet.', kind: 'Kind of document', file: 'File', save: 'Save document', saved: 'Document saved', open_one: 'Open: {kind}', remove_title: 'Remove this document?', remove_text: 'It leaves the list. You can upload it again later.', removed: 'Document removed' },
  ar: { title: 'المستندات', add: 'إضافة مستند', none: 'لا توجد مستندات بعد.', kind: 'نوع المستند', file: 'الملف', save: 'حفظ المستند', saved: 'تم حفظ المستند', open_one: 'افتح: {kind}', remove_title: 'حذف هذا المستند؟', remove_text: 'سيخرج من القائمة. يمكنك رفعه مرة أخرى لاحقا.', removed: 'تم حذف المستند' },
});
type Doc = { id: string; kind: string; fileId: string; expiresOn: string | null };
export type NewDoc<K> = { kind: K; fileId: string; expiresOn?: string };

/** Papers of a company, driver or vehicle. Without `onAdd` or `onRemove` the person may only read. */
export function Documents<K extends DocKind>({ items, kinds, onAdd, onRemove }: { items: Doc[] | undefined; kinds: readonly K[]; onAdd?: (doc: NewDoc<K>) => Promise<unknown>; onRemove?: (id: string) => Promise<unknown> }) {
  const t = useWords(words), c = useWords(common), k = useWords(docKinds), [adding, setAdding] = useState(false), [removing, setRemoving] = useState<string | null>(null);
  return (
    <Sheet title={t('title')} actions={onAdd && <Button small icon="plus" onClick={() => setAdding(true)}>{t('add')}</Button>}>
      {items && !items.length && <p className="text-ink-soft">{t('none')}</p>}
      <ul className="grid">{items?.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0 first:pt-0 last:pb-0">
          <span className="min-w-0 flex-1 basis-40 font-medium">{k(d.kind as DocKind)}</span><Expiry date={d.expiresOn} />
          <span className="flex gap-2"><Button small icon="file" aria-label={t('open_one', { kind: k(d.kind as DocKind) })} onClick={() => { openFile(`/files/${d.fileId}`).catch(toast); }}>{c('open')}</Button>{onRemove && <Button small look="plain" icon="trash" onClick={() => setRemoving(d.id)}>{c('remove')}</Button>}</span>
        </li>))}</ul>
      {onAdd && <Panel title={t('add')} open={adding} onClose={() => setAdding(false)}><DocumentForm kinds={kinds} onAdd={onAdd} onDone={() => setAdding(false)} /></Panel>}
      {onRemove && <Confirm title={t('remove_title')} open={!!removing} onClose={() => setRemoving(null)} action={c('remove')} danger onConfirm={async () => { await onRemove(removing!); toast(t('removed')); }}>{t('remove_text')}</Confirm>}
    </Sheet>);
}
function DocumentForm<K extends DocKind>({ kinds, onAdd, onDone }: { kinds: readonly K[]; onAdd: (doc: NewDoc<K>) => Promise<unknown>; onDone: () => void }) {
  const t = useWords(words), c = useWords(common), k = useWords(docKinds), [kind, setKind] = useState(''), [fileId, setFile] = useState<string | null>(null), [expiresOn, setExpires] = useState('');
  const save = useAction(async () => { await onAdd({ kind: kind as K, fileId: fileId ?? '', expiresOn: expiresOn || undefined }); toast(t('saved')); onDone(); });
  return (
    <Form error={save.error} onSubmit={() => { void save.go(); }}>
      <SelectField label={t('kind')} name="kind" value={kind} onChange={(e) => setKind(e.target.value)} options={kinds.map((x) => [x, k(x)])} />
      <FileField label={t('file')} name="fileId" value={fileId} onChange={setFile} />
      <TextField label={c('expires')} name="expiresOn" type="date" ltr optional value={expiresOn} onChange={(e) => setExpires(e.target.value)} />
      <Button type="submit" look="main" busy={save.busy} disabled={!kind || !fileId}>{t('save')}</Button>
    </Form>);
}
