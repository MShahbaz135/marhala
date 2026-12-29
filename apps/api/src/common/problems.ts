import type { ZodError } from 'zod';

type Issue = ZodError['issues'][number] & { minimum?: number | bigint; maximum?: number | bigint; origin?: string; format?: string; expected?: string; input?: unknown };
/** Zod's own messages are written for programmers. This says the same to a person. A message written in our code stays as it is. */
export function problemOf(raw: ZodError['issues'][number]): string {
  const i = raw as Issue;
  if (!/^(Invalid|Too (small|big)|Unrecognized|Expected|Required)/.test(i.message)) return i.message;
  if (i.code === 'invalid_type') return i.expected === 'int' ? 'Use a whole number' : 'Fill this in';
  // Money travels in halalas and percent in hundredths, but the person types SAR and percent.
  const field = String(i.path.at(-1) ?? ''), shown = (v: number) => /halalas/i.test(field) ? `SAR ${(Math.min(v, 1e12) / 100).toLocaleString('en-US')}` : /bps$/i.test(field) ? `${v / 100}%` : v > 1e15 ? '1,000,000,000,000,000' : v.toLocaleString('en-US');
  if (i.code === 'too_small') return i.origin === 'string' ? Number(i.minimum) <= 2 ? 'Fill this in' : `Use at least ${i.minimum} characters` : i.origin === 'array' ? `Add at least ${i.minimum}` : `Must be ${shown(Number(i.minimum))} or more`;
  if (i.code === 'too_big') return i.origin === 'string' ? `At most ${i.maximum} characters` : i.origin === 'array' ? `At most ${i.maximum}` : `Must be ${shown(Number(i.maximum))} or less`;
  if (i.code === 'invalid_format') return i.format === 'email' ? 'Use an email such as name@example.com' : i.format === 'datetime' ? 'Choose a date and a time' : i.format === 'date' ? 'Choose a date' : i.format === 'uuid' ? 'Choose one' : 'This is not correct';
  if (i.code === 'invalid_value') return 'Choose one';
  return 'This is not correct';
}

/** Every field message in Arabic. `{}` stands for a number or a list. test/problems.test.ts finds a message that is missing here. */
export const ARABIC: Record<string, string> = {
  'Fill this in': 'املأ هذا الحقل', 'Use at least {} characters': 'استخدم {} أحرف على الأقل', 'Use a whole number': 'استخدم عددا صحيحا', 'Add at least {}': 'أضف {} على الأقل', 'Must be {} or more': 'يجب أن يكون {} أو أكثر', 'At most {} characters': '{} حرفا كحد أقصى', 'At most {}': '{} كحد أقصى', 'Must be {} or less': 'يجب أن يكون {} أو أقل',
  'Use an email such as name@example.com': 'استخدم بريدا مثل name@example.com', 'Choose a date and a time': 'اختر التاريخ والوقت', 'Choose a date': 'اختر تاريخا', 'Choose one': 'اختر واحدا', 'This is not correct': 'هذا غير صحيح',
  'Ten digits': 'عشرة أرقام', 'Fifteen digits, starting and ending with 3': 'خمسة عشر رقما تبدأ وتنتهي بالرقم 3', 'Ten digits, starting with 1 or 2': 'عشرة أرقام تبدأ بـ 1 أو 2', 'Use a phone number such as {}': 'استخدم رقم جوال مثل {}', 'This date has passed': 'انتهى هذا التاريخ', 'At most 1 MB': '1 ميجابايت كحد أقصى',
  'Choose a company first': 'اختر الشركة أولا', 'Approve this company first': 'اعتمد هذه الشركة أولا',
  'Only our team can change this after the approval': 'فريقنا فقط يستطيع تغيير هذا بعد الاعتماد',
  'Load the goods for this stop first': 'حمل بضاعة هذه المحطة أولا', 'Must be larger than the inner radius': 'يجب أن يكون أكبر من النطاق الداخلي', 'Nothing is loaded. Ask staff to cancel the booking': 'لم يحمل شيء. اطلب من فريقنا إلغاء الحجز', 'Required for a delivery': 'مطلوب عند التسليم',
  'Some packages are scanned here already. Give each other package its own reason': 'مسحت بعض الطرود هنا بالفعل. حدد سببا لكل طرد متبق', 'This package was not loaded': 'لم يحمل هذا الطرد', 'This password is not correct': 'كلمة المرور هذه غير صحيحة', 'Use 2 to {} characters': 'استخدم من 2 إلى {} حرفا', 'Use 1 to 64 characters': 'استخدم من 1 إلى 64 حرفا', 'Wrong type or too small': 'النوع غير مناسب أو الحمولة أقل من المطلوب',
  'Must not be before `from`': 'يجب ألا يكون قبل تاريخ البداية', 'Choose at least one carrier': 'اختر ناقلا واحدا على الأقل', 'Choose at least one group': 'اختر مجموعة واحدة على الأقل', 'This city is not in the list': 'هذه المدينة ليست في القائمة', 'The booking must close before pickup': 'يجب أن يغلق الحجز قبل التحميل', 'This time has passed': 'انتهى هذا الوقت', 'Delivery must be after pickup': 'يجب أن يكون التسليم بعد التحميل', 'Use a time such as {}': 'استخدم وقتا مثل {}',
  'A quoted field is not closed or has text around it': 'علامة اقتباس غير مغلقة أو يوجد نص حولها', 'At most {} rows': '{} سطر كحد أقصى', 'There must be {} columns': 'يجب أن يكون هناك {} أعمدة', 'Use 1 to {} rows': 'استخدم من 1 إلى {} سطر', 'Say what is transported, in up to 200 characters': 'اذكر ما ينقل في 200 حرف كحد أقصى',
  'The first line must be {}, optionally followed by {}': 'يجب أن يكون السطر الأول {} ويمكن أن يليه {}', 'The first line must be {}': 'يجب أن يكون السطر الأول {}', 'At most {} packages per vehicle': '{} طرد كحد أقصى لكل مركبة', 'Say which products vehicle {} loads at each pickup': 'حدد المنتجات التي تحملها المركبة {} من كل موقع تحميل', 'Use a latitude such as {}': 'استخدم خط عرض مثل {}', 'Use a longitude such as {}': 'استخدم خط طول مثل {}',
  'Use a whole number from 1 to {}': 'استخدم عددا صحيحا من 1 إلى {}', 'Give each booking a reference, such as A1': 'أعط كل حجز مرجعا مثل A1', 'At most {} bookings in one file': '{} حجز كحد أقصى في الملف الواحد', 'This SKU is in the file twice': 'رمز الصنف هذا مكرر في الملف', 'This product is not in your list': 'هذا المنتج ليس في قائمتك', 'Start with a pickup and end with a delivery': 'ابدأ بتحميل وانته بتسليم',
  'Use one of {}': 'استخدم واحدا من {}', 'Use a price such as {}': 'استخدم سعرا مثل {}', 'Use a weight above 0 and up to 100000, such as 1.25': 'استخدم وزنا أكبر من 0 وحتى 100000 مثل 1.25', 'Choose the pickup stop of this product': 'اختر محطة تحميل هذا المنتج', 'Choose the delivery stop of this product': 'اختر محطة تسليم هذا المنتج', 'The delivery must come after the pickup': 'يجب أن يأتي التسليم بعد التحميل', 'There are not that many vehicles': 'لا يوجد هذا العدد من المركبات',
  'Write an address or choose it on the map': 'اكتب العنوان أو اختره على الخريطة', 'Choose the point on the map': 'حدد النقطة على الخريطة',
  'Who receives the goods here?': 'من يستلم البضاعة هنا؟', 'This is the same place as the stop before it': 'هذا هو موقع المحطة السابقة نفسه', 'Nothing is loaded or unloaded at this stop': 'لا يحمل ولا يفرغ شيء في هذه المحطة', 'This is not one of your saved places': 'هذا ليس من مواقعك المحفوظة', 'Two of your places have this name': 'اثنان من مواقعك لهما هذا الاسم', 'Use {}': 'استخدم {}',
};
const patterns = Object.entries(ARABIC).filter(([k]) => k.includes('{}')).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => ({ find: new RegExp(`^${k.split('{}').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)')}$`), v }));
/** The message in Arabic, or the English one when nobody translated it. */
export function inArabic(text: string): string {
  if (ARABIC[text]) return ARABIC[text];
  for (const { find, v } of patterns) { const m = find.exec(text); if (m) { let n = 0; return v.replace(/\{\}/g, () => m[++n]!); } }
  return text;
}
