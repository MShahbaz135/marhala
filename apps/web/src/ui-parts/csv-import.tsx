'use client';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { AreaField, Button, Code, Notice, Table, toast } from '@/ui';
import { readCsv } from './csv-file';
import { useWork } from './for-company';

const words = both({
  en: { intro: 'Choose a CSV file or paste its text. The first line is the header. When one row is wrong, nothing is saved.', choose: 'Choose a CSV file', paste: 'Or paste the text here', example: 'Download an example', send: 'Import', done: '{created} added, {updated} changed', problems: 'Nothing was saved. Correct these rows and try again.', row: 'Row', field: 'Field', problem: 'Problem' },
  ar: { intro: 'اختر ملف CSV أو الصق نصه. السطر الأول هو العناوين. إذا كان صف واحد خاطئا فلن يحفظ شيء.', choose: 'اختر ملف CSV', paste: 'أو الصق النص هنا', example: 'تنزيل مثال', send: 'استيراد', done: 'أضيف {created} وعدل {updated}', problems: 'لم يحفظ شيء. صحح هذه الصفوف ثم حاول مرة أخرى.', row: 'الصف', field: 'الحقل', problem: 'المشكلة' },
});
const quote = (cell: string) => /[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;

export function CsvImport({ path, header, example, file, onDone }: { path: '/products/import' | '/locations/import'; header: string[]; example: string[]; file: string; onDone: () => unknown }) {
  const work = useWork(), t = useWords(words), c = useWords(common), input = useRef<HTMLInputElement>(null), [csv, setCsv] = useState(''), [result, setResult] = useState<{ created: number; updated: number } | null>(null);
  const send = useAction(async () => {
    setResult(null);
    const r = await api.post(path, { csv }, work) as { created: number; updated?: number };
    setResult({ created: r.created, updated: r.updated ?? 0 }); setCsv(''); await onDone();
  });
  const download = () => {
    const url = URL.createObjectURL(new Blob([`\uFEFF${header.join()}\r\n${example.map(quote).join()}\r\n`], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const rows = send.error?.problems.map((p, n) => ({ ...p, n }));
  return (
    <form noValidate className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void send.go(); }}>
      <p className="text-ink-soft">{t('intro')}</p>
      <p className="text-small text-ink-soft wrap-anywhere"><Code>{header.join()}</Code></p>
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-hidden tabIndex={-1} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { const text = await readCsv(f); if (text === null) { toast(c('not_csv')); return; } setCsv(text); setResult(null); send.clear(); } }} />
        <Button icon="upload" onClick={() => input.current?.click()}>{t('choose')}</Button>
        <Button look="plain" icon="download" onClick={download}>{t('example')}</Button>
      </div>
      <AreaField label={t('paste')} name="csv" dir="ltr" rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} />
      {result && <Notice kind="good">{t('done', result)}</Notice>}
      {send.error && <Notice kind="bad">{rows?.length ? t('problems') : send.error.message}</Notice>}
      {!!rows?.length && <div className="-mx-6"><Table label={t('problem')} list={{ items: rows }} rowKey={(p) => p.n} empty="–" columns={[
        { title: t('row'), cell: (p) => p.row || '–' }, { title: t('field'), cell: (p) => <Code>{p.field}</Code> }, { title: t('problem'), main: true, cell: (p) => <bdi>{p.problem}</bdi> },
      ]} /></div>}
      <Button type="submit" look="main" busy={send.busy} disabled={!csv.trim()}>{t('send')}</Button>
    </form>);
}
