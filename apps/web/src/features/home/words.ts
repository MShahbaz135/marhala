import { both } from '@/lib/i18n';

export const words = both({
  en: {
    staff_home: 'Welcome, {name}', staff_home_text: 'Choose a part of the platform in the menu. A staff admin decides which parts you see.',
    hello_1: 'Good morning, {name}', hello_2: 'Good afternoon, {name}', hello_3: 'Good evening, {name}', new_booking: 'New booking', find_work: 'Find work', check_companies: 'Check companies',
    period: 'Period', days: '7 days', weeks: '8 weeks', months: '12 months', week_of: 'Week of {date}', more: '{n} more than before', less: '{n} less than before', same: 'Same as before', see_all: 'See all', today: '{n} close today', later: '{n} later',
    need_price: '{n|booking waits|bookings wait} for a price', need_driver: '{n|order needs|orders need} a driver', need_papers: '{n|paper expires|papers expire} soon', needs: 'What needs you now',
    shippers: 'New shippers', carriers: 'New carriers', approval: 'Waiting for approval', approval_parts: 'Shippers: {a}, carriers: {b}', accepted: 'Accepted bookings', accepted_by: 'Accepted by carriers', no_carrier: 'Waiting for a carrier', road: 'On the road', road_parts: '{a} driving, {b} at a stop', delivered: 'Delivered orders', can_accept: 'Bookings you can accept', open_bookings: 'Open bookings', accepted_you: 'Accepted by you', free: 'Free drivers', free_parts: '{n} on a trip', income: 'Income from finished orders',
    companies: 'New companies', shippers_short: 'Shippers', carriers_short: 'Carriers', your_bookings: 'Your bookings', booked: 'Booked', accepted_short: 'Accepted', work: 'Work for you', offered: 'New bookings',
    trucks: 'What the trucks do now', trips: 'trips', no_trucks: 'No truck is on a trip now.', routes: 'Busiest routes', who: 'Who accepts your bookings', where: 'Where the work is now', no_top: 'No accepted bookings in this time.', no_work: 'There is no open booking now.',
    share: 'Bookings that found a carrier', share_you: 'Bookings that you accepted', of: '{a} of {b}', share_before: 'Before: {n}%', share_none: 'No bookings in this time.', closes: 'Closes {time}', since: 'Since {time}', no_company: 'No company waits for approval.', no_waiting: 'No booking waits for a carrier.',
    pending_title: 'Our team checks your company', pending: 'You can use everything after the approval. Add your documents now, so it goes faster.', rejected_title: 'Your company is not approved yet', rejected: 'Reason: {reason}. Change your details or add documents, and we check again.', documents: 'Add documents', driver: 'Drivers use the phone app',
  },
  ar: {
    staff_home: 'مرحبا {name}', staff_home_text: 'اختر قسما من القائمة. مدير الفريق يحدد الأقسام التي تراها.',
    hello_1: 'صباح الخير، {name}', hello_2: 'مساء الخير، {name}', hello_3: 'مساء الخير، {name}', new_booking: 'حجز جديد', find_work: 'ابحث عن عمل', check_companies: 'راجع الشركات',
    period: 'الفترة', days: '7 أيام', weeks: '8 أسابيع', months: '12 شهرا', week_of: 'أسبوع {date}', more: 'أكثر من السابق بـ {n}', less: 'أقل من السابق بـ {n}', same: 'مثل السابق', see_all: 'عرض الكل', today: 'تغلق اليوم: {n}', later: 'لاحقا: {n}',
    need_price: '{n|حجز واحد|حجزان|حجوزات|حجزا|حجز} بانتظار السعر', need_driver: '{n|طلب واحد|طلبان|طلبات|طلبا|طلب} بدون سائق', need_papers: '{n|مستند واحد|مستندان|مستندات|مستندا|مستند} قرب الانتهاء', needs: 'ما يحتاج إليك الآن',
    shippers: 'شاحنون جدد', carriers: 'ناقلون جدد', approval: 'بانتظار الموافقة', approval_parts: 'الشاحنون: {a}، الناقلون: {b}', accepted: 'حجوزات مقبولة', accepted_by: 'قبلها الناقلون', no_carrier: 'بانتظار ناقل', road: 'على الطريق', road_parts: 'تسير: {a}، في محطة: {b}', delivered: 'طلبات تم تسليمها', can_accept: 'حجوزات يمكنك قبولها', open_bookings: 'حجوزات مفتوحة', accepted_you: 'قبلتها أنت', free: 'سائقون متاحون', free_parts: 'في رحلة: {n}', income: 'دخل الطلبات المنتهية',
    companies: 'الشركات الجديدة', shippers_short: 'الشاحنون', carriers_short: 'الناقلون', your_bookings: 'حجوزاتك', booked: 'تم الحجز', accepted_short: 'تم القبول', work: 'العمل المتاح لك', offered: 'حجوزات جديدة',
    trucks: 'ماذا تفعل الشاحنات الآن', trips: 'رحلات', no_trucks: 'لا توجد شاحنة في رحلة الآن.', routes: 'أكثر الطرق ازدحاما', who: 'من يقبل حجوزاتك', where: 'أين العمل الآن', no_top: 'لا توجد حجوزات مقبولة في هذه الفترة.', no_work: 'لا يوجد حجز مفتوح الآن.',
    share: 'حجوزات وجدت ناقلا', share_you: 'حجوزات قبلتها أنت', of: '{a} من {b}', share_before: 'سابقا: {n}%', share_none: 'لا توجد حجوزات في هذه الفترة.', closes: 'يغلق {time}', since: 'منذ {time}', no_company: 'لا توجد شركة بانتظار الموافقة.', no_waiting: 'لا يوجد حجز بانتظار ناقل.',
    pending_title: 'فريقنا يراجع شركتك', pending: 'يمكنك استخدام كل شيء بعد الموافقة. أضف مستنداتك الآن لتسريع ذلك.', rejected_title: 'لم تتم الموافقة على شركتك بعد', rejected: 'السبب: {reason}. عدل بياناتك أو أضف مستندات وسنراجعها مجددا.', documents: 'أضف المستندات', driver: 'يستخدم السائقون تطبيق الجوال',
  },
});
