'use client';
import { openFile, type Item } from '@/lib/api';
import { groupOf, useApp, useList, useMe, useName, useWords } from '@/lib/app';
import { both } from '@/lib/i18n';
import { common } from '@/lib/words';
import { Code, Money, Page, Table, Tag, toast } from '@/ui';

const words = both({
  en: { title: 'Invoices', payments: 'Payments', invoice: 'Invoice', issued: 'Issued', amount: 'Amount with VAT', empty: 'An invoice appears here when a booking is finished.' },
  ar: { title: 'الفواتير', payments: 'المستحقات', invoice: 'الفاتورة', issued: 'تاريخ الإصدار', amount: 'المبلغ مع الضريبة', empty: 'تظهر الفاتورة هنا عند انتهاء الحجز.' },
});
type Invoice = Item<'/invoices'>;

export function Invoices() {
  const { f } = useApp(), t = useWords(words), c = useWords(common), name = useName(), me = useMe().data, list = useList('/invoices');
  const carrier = !!me && groupOf(me) === 'carrier', title = t(carrier ? 'payments' : 'title');
  return (
    <Page title={title}>
      <Table label={title} list={list} rowKey={(i) => i.id} onOpen={(i: Invoice) => { openFile(`/invoices/${i.id}/pdf`).catch(toast); }} empty={t('empty')} columns={[
        { title: t('invoice'), main: true, cell: (i) => <span className="inline-flex items-center gap-2"><Code>{i.number}</Code>{i.kind === 'return' && <Tag>{c('return')}</Tag>}</span> },
        { title: c('booking'), cell: (i) => <span><Code>{i.bookingNumber}</Code>{i.orderNumber && <span className="block text-small text-ink-soft"><Code>{i.orderNumber}</Code></span>}</span> },
        { title: c('shipper'), cell: (i) => <bdi>{name({ nameEn: i.shipperEn, nameAr: i.shipperAr })}</bdi> },
        { title: t('issued'), cell: (i) => f.date(i.issuedAt) },
        { title: carrier ? c('your_pay') : t('amount'), end: true, cell: (i) => <Money halalas={carrier ? i.price.carrierHalalas : i.price.totalHalalas} /> },
      ]} />
    </Page>);
}
