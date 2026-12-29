import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { ZodValidationException } from 'nestjs-zod';
import type { Request, Response } from 'express';
import type { ZodError } from 'zod';
import { inArabic, problemOf } from './problems';

/** Every error the API can return: status, English text, Arabic text. Clients use the code, people read the text. */
export const ERRORS = {
  validation: [400, 'Some fields are not correct.', 'بعض الحقول غير صحيحة.'],
  unauthorized: [401, 'Please sign in.', 'يرجى تسجيل الدخول.'],
  wrong_login: [401, 'The phone, email or password is not correct.', 'رقم الجوال أو البريد أو كلمة المرور غير صحيحة.'],
  account_blocked: [403, 'This account is blocked. Contact support.', 'هذا الحساب موقوف. تواصل مع الدعم.'],
  wrong_code: [401, 'The code is wrong or has expired.', 'الرمز غير صحيح أو منتهي الصلاحية.'],
  forbidden: [403, 'You are not allowed to do this.', 'غير مسموح لك بهذا الإجراء.'],
  company_not_approved: [403, 'Your company is waiting for approval.', 'شركتك في انتظار الموافقة.'],
  not_found: [404, 'Not found.', 'غير موجود.'],
  too_many_tries: [429, 'Too many tries. Wait 15 minutes.', 'محاولات كثيرة. انتظر 15 دقيقة.'],
  already_exists: [409, 'This already exists.', 'هذا موجود مسبقا.'],
  already_taken: [409, 'Already taken by another carrier.', 'تم قبول الحجز من ناقل آخر.'],
  not_for_carrier: [409, 'This carrier cannot accept this booking. The shipper chose who may see it.', 'لا يمكن لهذا الناقل قبول هذا الحجز. الشاحن اختار من يراه.'],
  booking_closed: [409, 'This booking is closed.', 'هذا الحجز مغلق.'],
  wrong_step: [409, 'This is not possible at the current step.', 'هذا غير ممكن في المرحلة الحالية.'],
  scan_started: [409, 'A package is already scanned, so this cannot be cancelled.', 'تم مسح طرد بالفعل، لا يمكن الإلغاء.'],
  driver_busy: [409, 'The driver already has an active trip.', 'لدى السائق رحلة نشطة.'],
  not_available: [409, 'The driver or vehicle is not available.', 'السائق أو المركبة غير متاحة.'],
  document_expired: [409, 'A licence or registration has expired.', 'انتهت صلاحية رخصة أو استمارة.'],
  outside_geofence: [409, 'You are too far from this location.', 'أنت بعيد عن هذا الموقع.'],
  packages_open: [409, 'Some packages are not scanned yet.', 'بعض الطرود لم تمسح بعد.'],
  photo_required: [400, 'A photo is required.', 'الصورة مطلوبة.'],
  note_required: [400, 'A note is required.', 'الملاحظة مطلوبة.'],
  too_large: [413, 'This is too large to send in one go.', 'الحجم أكبر من أن يرسل دفعة واحدة.'],
  wrong_file: [400, 'Only JPEG, PNG, WebP or PDF files up to 10 MB are allowed.', 'يسمح فقط بملفات JPEG أو PNG أو WebP أو PDF حتى 10 ميجابايت.'],
  blocked_by_staff: [409, 'Our team blocked this person. Contact support.', 'قام فريقنا بحظر هذا الشخص. تواصل مع الدعم.'],
  in_use: [409, 'An open booking uses this. Try again when it is closed.', 'يستخدمه حجز مفتوح. حاول بعد إغلاقه.'],
  internal: [500, 'Something went wrong. Please try again.', 'حدث خطأ. يرجى المحاولة مرة أخرى.'],
} as const satisfies Record<string, readonly [number, string, string]>;
export type ErrorCode = keyof typeof ERRORS;

export class AppError extends HttpException {
  constructor(readonly code: ErrorCode, readonly details?: unknown) { super(code, ERRORS[code][0]); }
}

const byStatus: Record<number, ErrorCode> = { 400: 'validation', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 413: 'too_large', 429: 'too_many_tries' };

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private log = new Logger('Errors');
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const { status, body } = toErrorBody(error, http.getRequest<Request>().headers['accept-language']);
    if (status >= 500) this.log.error(error instanceof Error ? error.stack : String(error));
    http.getResponse<Response>().status(status).json(body);
  }
}

export function toErrorBody(error: unknown, language?: string) {
  let code: ErrorCode = 'internal';
  let details: unknown;
  if (error instanceof AppError) { code = error.code; details = error.details; }
  else if (error instanceof ZodValidationException) {
    code = 'validation';
    details = (error.getZodError() as ZodError).issues.map((i) => ({ field: i.path.join('.'), problem: problemOf(i) }));
  } else if (error instanceof HttpException) code = byStatus[error.getStatus()] ?? (error.getStatus() < 500 ? 'validation' : 'internal');
  else if (pgCode(error) === '23505') code = 'already_exists';
  else if ((error as { type?: string })?.type?.startsWith('entity.')) code = (error as { type: string }).type === 'entity.too.large' ? 'too_large' : 'validation'; // from the body reader
  const [status, en, ar] = ERRORS[code], arabic = language?.toLowerCase().startsWith('ar');
  if (arabic && Array.isArray(details)) details = details.map((d) => d && typeof d.problem === 'string' ? { ...d, problem: inArabic(d.problem) } : d);
  return { status, body: { code, message: arabic ? ar : en, ...(details !== undefined && { details }) } };
}

/** Drizzle wraps database errors, so look at the cause as well. */
export function pgCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } } | undefined;
  return e?.cause?.code ?? e?.code;
}
export function pgConstraint(error: unknown): string | undefined {
  const e = error as { constraint?: string; cause?: { constraint?: string } } | undefined;
  return e?.cause?.constraint ?? e?.constraint;
}
