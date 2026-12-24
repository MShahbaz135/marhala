import { brand } from '@freight/brand';
import * as bwip from 'bwip-js/node';
import { bookingNo, orderNo } from '../common/numbers';
import type { OrdersService } from '../orders/orders.service';
import { c, Paper, pt, Two } from './pdf';

type Detail = Awaited<ReturnType<OrdersService['detail']>>;
type Timeline = Awaited<ReturnType<OrdersService['timeline']>>;
const two = (en: string, ar: string): Two => ({ en, ar });
const riyadh = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const when = (d: Date | null) => d ? riyadh.format(d).replace(',', '') : '';
const day = (d: Date) => when(d).slice(0, 11);
export const sar = (h: number) => `SAR ${Math.trunc(h / 100).toLocaleString('en-US')}.${String(h % 100).padStart(2, '0')}`;
export const invoiceNo = (n: number) => `INV-${String(n).padStart(6, '0')}`;
const receiver = (s: { receiverName: string | null; receiverPhone: string | null }) => [s.receiverName, s.receiverPhone].filter(Boolean).join('  ');

const mm = (n: number) => (n * 72) / 25.4;
/** One 100 × 150 mm label per package, for a label printer or a normal one. */
export async function labels({ order, stops, packages }: Detail) {
  const p = new Paper([mm(100), mm(150)], mm(6), `Labels ${orderNo(order.number)}`);
  for (const pack of packages) {
    const from = stops.find((s) => s.id === pack.pickupStopId)!, to = stops.find((s) => s.id === pack.stopId)!, code = pack.printedCode ?? pack.code;
    p.page();
    p.text(brand.name.en, p.margin, p.y, p.width / 2, { size: 13, weight: 'SemiBold' });
    p.text(brand.name.ar, p.margin + p.width / 2, p.y, p.width / 2, { size: 13, weight: 'SemiBold', rtl: true });
    p.y += 26;
    p.doc.image(await bwip.toBuffer({ bcid: 'code128', text: code, height: 18, scale: 4, includetext: false }), p.margin, p.y, { width: p.width, height: mm(22) });
    p.y += mm(22) + 5;
    p.y += p.text(code, p.margin, p.y, p.width, { size: 15, weight: 'SemiBold', align: 'center' }) + 6;
    p.line(p.y, c.ink); p.y += 8;
    const block = (label: Two, name: string, rows: string[], size: number) => {
      p.text(label.en, p.margin, p.y, p.width / 2, { size: pt.tiny, color: c.inkSoft });
      p.y += p.text(label.ar, p.margin + p.width / 2, p.y, p.width / 2, { size: pt.tiny, color: c.inkSoft, rtl: true });
      p.y += p.text(name, p.margin, p.y, p.width, { size, weight: 'SemiBold', lines: 2 });
      for (const r of rows.filter(Boolean)) p.y += p.text(r, p.margin, p.y, p.width, { size: pt.body, lines: 2 });
      p.y += 7;
    };
    block(two('From', 'من'), from.name, [from.address], 11);
    block(two('To', 'إلى'), to.name, [to.address, receiver(to)], 16);
    block(two('Item', 'الصنف'), pack.nameEn, [pack.nameAr === pack.nameEn ? '' : pack.nameAr], 11);
    p.y = p.bottom - 20; p.line(p.y, c.ink); p.y += 6;
    p.text(orderNo(order.number), p.margin, p.y, p.width / 2, { weight: 'SemiBold' });
    p.text(`${pack.pieceNo} / ${packages.length}`, p.margin + p.width / 2, p.y, p.width / 2, { weight: 'SemiBold', align: 'end' });
  }
  return p.finish();
}

function trip(p: Paper, d: Detail) {
  p.heading(two('Trip', 'الرحلة'));
  p.row(two('Booking', 'الحجز'), bookingNo(d.booking.number));
  if (d.parentOrder) p.row(two('Return of', 'إرجاع الطلب'), orderNo(d.parentOrder.number));
  p.row(two('Shipper', 'الشاحن'), d.shipper.nameEn === d.shipper.nameAr ? d.shipper.nameEn : `${d.shipper.nameEn}\n${d.shipper.nameAr}`);
  if (d.carrier) p.row(two('Carrier', 'الناقل'), `${d.carrier.nameEn}\n${d.carrier.nameAr}`);
  if (d.driver) p.row(two('Driver', 'السائق'), `${d.driver.fullName}  ${d.driver.phone}\nLicence ${d.driver.licenseNumber}`);
  if (d.vehicle) p.row(two('Vehicle', 'المركبة'), d.vehicle.plate);
  p.row(two('Goods', 'البضاعة'), `${d.booking.goodsDescription}, ${d.booking.weightKg.toLocaleString('en-US')} kg`);
  if (d.booking.notes) p.row(two('Notes', 'ملاحظات'), d.booking.notes);
}

/** The paper that travels with the truck: who, what, where, and room for signatures. */
export function transportDocument(d: Detail) {
  const p = new Paper('A4', 44, `Transport document ${orderNo(d.order.number)}`);
  p.title(two('Transport document', 'وثيقة نقل'), orderNo(d.order.number), day(d.booking.pickupAt));
  trip(p, d);
  p.heading(two('Stops', 'المحطات'));
  p.table([{ title: two('No.', 'رقم'), width: 28 }, { title: two('Stop', 'المحطة'), width: 70 }, { title: two('Place', 'المكان'), width: 210 }, { title: two('Contact', 'جهة الاتصال'), width: 130 }, { title: two('Packages', 'الطرود'), width: 60, end: true }],
    d.stops.map((s) => [String(s.seq), s.kind === 'pickup' ? 'Pickup' : 'Delivery', `${s.name}\n${s.address}`, receiver(s).replace('  ', '\n'), String(d.packages.filter((x) => (s.kind === 'pickup' ? x.pickupStopId : x.stopId) === s.id).length)]));
  p.heading(two('Packages', 'الطرود'));
  p.table([{ title: two('Code', 'الرمز'), width: 110 }, { title: two('SKU', 'رمز الصنف'), width: 90 }, { title: two('Item', 'الصنف'), width: 230 }, { title: two('Stop', 'المحطة'), width: 50, end: true }],
    d.packages.map((x) => [x.printedCode ?? x.code, x.sku, x.nameEn === x.nameAr ? x.nameEn : `${x.nameEn}\n${x.nameAr}`, String(d.stops.find((s) => s.id === x.stopId)!.seq)]));
  p.room(120); p.y += 24;
  const w = (p.width - 32) / 3;
  [two('Sender', 'المرسل'), two('Driver', 'السائق'), two('Receiver', 'المستلم')].forEach((t, n) => {
    const x = p.margin + n * (w + 16);
    p.doc.moveTo(x, p.y + 50).lineTo(x + w, p.y + 50).lineWidth(0.6).strokeColor(c.lineStrong).stroke();
    p.text(t.en, x, p.y + 56, w / 2, { size: pt.small, color: c.inkSoft }); p.text(t.ar, x + w / 2, p.y + 56, w / 2, { size: pt.small, color: c.inkSoft, rtl: true });
  });
  return p.finish();
}

const EVENTS: Record<string, string> = {
  created: 'Order made', carrier_accepted: 'Carrier accepted', assigned: 'Driver chosen', reassigned: 'Driver changed', driver_accepted: 'Driver accepted', driver_declined: 'Driver declined', loading_started: 'Loading started',
  left_pickup: 'Pickup finished', stop_delivered: 'Delivery finished', stop_failed: 'Could not deliver', return_created: 'Return started', delivered: 'Order delivered', partly_delivered: 'Order partly delivered', not_delivered: 'Order not delivered', cancelled: 'Order cancelled',
  approaching: 'Near', arrived: 'Arrived at', departing: 'Leaving', left: 'Left',
};
const OUTCOME: Record<string, string> = { pending: 'Not scanned', delivered: 'Delivered', damaged: 'Damaged', refused: 'Refused', wrong_item: 'Wrong item', missing: 'Missing', undelivered: 'Not delivered' };
/** What really happened, with the times, the outcome of every package and the proofs. */
export function tripReport(d: Detail, timeline: Timeline, images: { stopId: string; kind: string; content: Buffer }[], distanceKm: number) {
  const p = new Paper('A4', 44, `Trip report ${orderNo(d.order.number)}`);
  p.title(two('Trip report', 'تقرير الرحلة'), orderNo(d.order.number), when(d.order.completedAt ?? new Date()));
  trip(p, d);
  p.row(two('Distance driven', 'المسافة المقطوعة'), distanceKm ? `${distanceKm.toLocaleString('en-US')} km` : 'No GPS points');
  p.row(two('Delivered', 'تم التسليم'), `${d.packages.filter((x) => x.deliveryStatus === 'delivered').length} of ${d.packages.length} packages`);
  if (d.returnOrder) p.row(two('Return order', 'طلب الإرجاع'), orderNo(d.returnOrder.number));
  p.heading(two('Stops', 'المحطات'));
  const RESULT: Record<string, string> = { completed: 'Done', failed: 'Failed', skipped: 'Left out', pending: 'Open' };
  p.table([{ title: two('No.', 'رقم'), width: 28 }, { title: two('Place', 'المكان'), width: 170 }, { title: two('Arrived', 'الوصول'), width: 100 }, { title: two('Finished', 'الانتهاء'), width: 100 }, { title: two('Received by', 'استلمها'), width: 90 }, { title: two('Result', 'النتيجة'), width: 60 }],
    d.stops.map((s) => [String(s.seq), `${s.name}\n${s.kind === 'pickup' ? 'Pickup' : 'Delivery'}`, when(s.arrivedAt), when(s.completedAt), s.receivedBy ?? '', RESULT[s.status]! + (s.failedAttempts ? `\n${s.failedAttempts} failed` : '')]));
  p.heading(two('Packages', 'الطرود'));
  p.table([{ title: two('Code', 'الرمز'), width: 110 }, { title: two('Item', 'الصنف'), width: 230 }, { title: two('Result', 'النتيجة'), width: 110 }],
    d.packages.map((x) => [x.printedCode ?? x.code, x.nameEn === x.nameAr ? x.nameEn : `${x.nameEn}\n${x.nameAr}`, x.pickupStatus === 'not_loaded' ? 'Not loaded' : OUTCOME[x.deliveryStatus]!]));
  p.heading(two('Timeline', 'التسلسل الزمني'));
  p.table([{ title: two('Time', 'الوقت'), width: 110 }, { title: two('Event', 'الحدث'), width: 340 }], timeline.map((e) => [when(e.occurredAt), [EVENTS[e.type] ?? e.type, e.place ?? (e.data as { stop?: string }).stop].filter(Boolean).join(': ')]));
  if (images.length) {
    p.heading(two('Photos and signatures', 'الصور والتواقيع'));
    const w = (p.width - 24) / 3, h = 118;
    images.forEach((img, n) => {
      if (n % 3 === 0) p.room(h + 34);
      const x = p.margin + (n % 3) * (w + 12), stop = d.stops.find((s) => s.id === img.stopId)!;
      p.doc.save().roundedRect(x, p.y, w, h, 6).clip();
      try { p.doc.image(img.content, x, p.y, { fit: [w, h], align: 'center', valign: 'center' }); } catch { p.text('This image cannot be printed', x, p.y + h / 2, w, { size: pt.tiny, align: 'center' }); }
      p.doc.restore();
      p.text(`${img.kind === 'signature' ? 'Signature' : 'Photo'}, ${stop.name}`, x, p.y + h + 4, w, { size: pt.tiny, color: c.inkSoft, lines: 1 });
      if (n % 3 === 2 || n === images.length - 1) p.y += h + 24;
    });
  }
  return p.finish();
}

export type Party = { nameEn: string; nameAr: string; crNumber: string; taxNumber: string | null; phone: string; email: string };
export type InvoiceData = { number: number; kind: 'delivery' | 'return'; issuedAt: Date; bookingNumber: number; orderNumbers: string[]; route: string; vehicles: number; shipper: Party; carrier: Party; carrierHalalas: number; marginHalalas: number; vatHalalas: number; totalHalalas: number };
/** Shippers get an invoice. Carriers get a payment statement with only their own amount. */
export function invoice(i: InvoiceData, reader: 'shipper' | 'carrier' | 'staff') {
  const forCarrier = reader === 'carrier';
  const p = new Paper('A4', 44, invoiceNo(i.number));
  p.title(forCarrier ? two('Payment statement', 'كشف مستحقات') : two('Invoice', 'فاتورة'), invoiceNo(i.number), day(i.issuedAt));
  const party = (label: Two, x: Party) => p.row(label, [x.nameEn, x.nameAr, `CR ${x.crNumber}${x.taxNumber ? `   VAT ${x.taxNumber}` : ''}`, `${x.phone}   ${x.email}`].join('\n'));
  p.heading(two('Parties', 'الأطراف'));
  p.row(two('From', 'من'), [brand.legalName, brand.supportEmail].join('\n'));
  party(forCarrier ? two('Carrier', 'الناقل') : two('Bill to', 'فاتورة إلى'), forCarrier ? i.carrier : i.shipper);
  p.heading(two('Transport', 'النقل'));
  p.row(two('Booking', 'الحجز'), bookingNo(i.bookingNumber));
  p.row(two('Orders', 'الطلبات'), i.orderNumbers.join(', '));
  p.row(two('Route', 'المسار'), i.route);
  p.row(two('Vehicles', 'المركبات'), String(i.vehicles));
  p.heading(two('Amounts', 'المبالغ'));
  const amount = (label: Two, halalas: number, strong = false) => p.row(label, sar(halalas), strong ? { weight: 'SemiBold', size: pt.title } : {});
  if (forCarrier) amount(two('Your pay', 'مستحقاتك'), i.carrierHalalas, true);
  else {
    amount(i.kind === 'return' ? two('Return freight', 'أجرة الإرجاع') : two('Freight', 'أجرة النقل'), i.carrierHalalas + i.marginHalalas);
    amount(two('VAT', 'ضريبة القيمة المضافة'), i.vatHalalas);
    p.y += 4;
    amount(two('Total', 'الإجمالي'), i.totalHalalas, true);
  }
  p.y = p.bottom - 24;
  p.text('This paper is not a ZATCA e-invoice yet.', p.margin, p.y, p.width / 2, { size: pt.tiny, color: c.inkSoft });
  p.text('هذه الورقة ليست فاتورة إلكترونية معتمدة من هيئة الزكاة بعد.', p.margin + p.width / 2, p.y, p.width / 2, { size: pt.tiny, color: c.inkSoft, rtl: true });
  return p.finish();
}
