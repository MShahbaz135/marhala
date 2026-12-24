import { Injectable } from '@nestjs/common';
import { activityLog, outbox } from '../db/schema';
import type { Database, Tx } from '../db';

/* Text lives here in both languages. {brand} is filled from the brand folder, never typed by hand. */
import { brand } from '@freight/brand';

const TEMPLATES = {
  login_code: { en: ['Sign-in code', 'Your {brand} code is {code}. It works for 2 minutes.'], ar: ['رمز الدخول', 'رمز {brand} الخاص بك هو {code}. صالح لمدة دقيقتين.'] },
  reset_code: { en: ['Reset your password', 'Your {brand} password reset code is {code}. It works for 10 minutes.'], ar: ['إعادة تعيين كلمة المرور', 'رمز إعادة تعيين كلمة المرور في {brand} هو {code}. صالح لمدة 10 دقائق.'] },
  company_approved: { en: ['Your company is approved', 'You can now use {brand}.'], ar: ['تمت الموافقة على شركتك', 'يمكنك الآن استخدام {brand}.'] },
  company_rejected: { en: ['Your company was not approved', 'Reason: {reason}'], ar: ['لم تتم الموافقة على شركتك', 'السبب: {reason}'] },
  driver_assigned: { en: ['New trip', 'You have a new trip: {order}.'], ar: ['رحلة جديدة', 'لديك رحلة جديدة: {order}.'] },
  order_finished: { en: ['Order finished', 'Order {order} is finished: {status}.'], ar: ['انتهى الطلب', 'انتهى الطلب {order}: {status}.'] },
  truck_arrived: { en: ['The truck has arrived', 'Order {order} has arrived at {stop}.'], ar: ['وصلت الشاحنة', 'وصل الطلب {order} إلى {stop}.'] },
} as const;
export type Template = keyof typeof TEMPLATES;

@Injectable()
export class Messenger {
  /** The dummy sender: the message is saved, never sent. A real provider replaces only this method. */
  async send(db: Database | Tx, m: { channel: 'sms' | 'email' | 'push'; to: string; locale: string; template: Template; values?: Record<string, string> }) {
    const locale = m.locale === 'ar' ? 'ar' : 'en';
    const [subject, body] = TEMPLATES[m.template][locale];
    const values: Record<string, string> = { brand: brand.name[locale], ...m.values };
    const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
    await db.insert(outbox).values({ channel: m.channel, recipient: m.to, template: m.template, locale, subject: fill(subject), body: fill(body) });
  }
}

export const logActivity = (db: Database | Tx, actorId: string | null, action: string, entity: string, entityId: string, data: Record<string, unknown> = {}) =>
  db.insert(activityLog).values({ actorId, action, entity, entityId, data });
