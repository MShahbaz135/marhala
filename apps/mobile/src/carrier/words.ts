import { words } from '@/lib/app';
import { both, type Noun } from '@/lib/i18n';

export const TRIPS: Noun = { en: ['trip waiting', 'trips waiting'], ar: ['رحلة واحدة بالانتظار', 'رحلتان بالانتظار', 'رحلات بالانتظار', 'رحلة بالانتظار', 'رحلة بالانتظار'] };

export const carrierWords = both({
  en: { today: 'Today', find: 'Find work', find_tab: 'Find work', orders: 'Orders', map: 'Map', menu: 'Menu', retry: 'Try again', loading_page: 'Loading',
    needs_you: 'What needs you', without_driver: 'Orders without a driver', to_accept: 'Bookings to accept', free_drivers: 'Free drivers', expiring: 'Papers that expire', on_web: 'Open the website to renew them.', on_road: 'Trucks on the road', none_on_road: 'No truck is on the road now.',
    pending_title: 'Waiting for approval', pending_text: 'We are checking your company. You can work here when it is approved.', rejected_title: 'Not approved', rejected_text: 'Reason: {reason}', docs_on_web: 'Add documents on the website.',
    use_web: 'Please use the website', use_web_text: 'This app is for drivers and carriers.',
    arrives: 'Arrives {t}', call: 'Call {name}', open_order: 'Open the order',
    empty_open: 'No open bookings now. New work appears here as soon as a shipper makes it.', your_pay: 'Your pay', urgent: 'Urgent', pickup: 'Pickup', closes: 'Closes', deliver_by: 'Deliver by', vehicles: 'Vehicles', weight_each: 'Weight per vehicle', goods: 'Goods', notes: 'Notes', booking: 'Booking', all_vehicles: 'For all vehicles',
    accept_for: 'Accept for {money}', accept_title: 'Accept this booking?', accept_text: 'You promise the vehicles for the pickup time. Next you choose a driver and a vehicle for each order.', accept: 'Accept booking', accepted: 'Booking accepted. Now choose a driver for each order.', taken: 'Another carrier accepted it first', closed: 'This booking is closed', back_find: 'Back to Find work',
    need_driver: 'Need a driver', road: 'On the road', all: 'All', search: 'Order number, driver or plate', empty_need: 'Every order has a driver.', empty_road: 'No truck is on the road now.', empty_all: 'No orders yet. Find work and accept a booking.', empty_search: 'No order matches.',
    order: 'Order', return_of: 'Return of {order}', is_return: 'Return', driver: 'Driver', vehicle: 'Vehicle', stops: 'Stops', delivered_of: '{a} of {b} delivered', packages: 'Packages', history: 'What happened', received_by: 'Received by {name}', done_at: 'Done {t}', arrived_at: 'Arrived {t}',
    assign: 'Choose driver and vehicle', reassign: 'Change driver or vehicle', choose_driver: 'Driver', choose_vehicle: 'Vehicle', send: 'Send to the driver', assigned_done: 'Sent to the driver', free: 'Free', no_drivers: 'No driver is free. Add or switch on a driver on the website.', no_vehicles: 'No {type} can carry {kg}. Add one on the website.',
    zoom_in: 'Zoom in', zoom_out: 'Zoom out', whole: 'Whole country', map_label: 'Map of the trucks. Tap a truck to see its order.', close: 'Close', now: 'Updated just now', ago_min: 'Updated {n} min ago', ago_hour: 'Updated {n} h ago', no_point: 'No position yet',
    notifications: 'Notifications', read_all: 'Mark all as read', unread: 'New', no_news: 'Nothing yet. News about your bookings and orders appears here.', language: 'العربية', sign_out: 'Sign out' },
  ar: { today: 'اليوم', find: 'ابحث عن عمل', find_tab: 'عمل جديد', orders: 'الطلبات', map: 'الخريطة', menu: 'القائمة', retry: 'حاول مرة أخرى', loading_page: 'جار التحميل',
    needs_you: 'ما يحتاج إليك', without_driver: 'طلبات بلا سائق', to_accept: 'حجوزات يمكن قبولها', free_drivers: 'السائقون المتاحون', expiring: 'مستندات ستنتهي', on_web: 'افتح الموقع لتجديدها.', on_road: 'الشاحنات على الطريق', none_on_road: 'لا توجد شاحنة على الطريق الآن.',
    pending_title: 'بانتظار الموافقة', pending_text: 'نراجع بيانات شركتك. يمكنك العمل هنا بعد الموافقة.', rejected_title: 'لم تعتمد', rejected_text: 'السبب: {reason}', docs_on_web: 'أضف المستندات من الموقع.',
    use_web: 'استخدم الموقع من فضلك', use_web_text: 'هذا التطبيق للسائقين والناقلين.',
    arrives: 'الوصول {t}', call: 'اتصل بـ {name}', open_order: 'افتح الطلب',
    empty_open: 'لا توجد حجوزات متاحة الآن. يظهر العمل الجديد هنا فور إنشائه من الشاحن.', your_pay: 'أجرتك', urgent: 'عاجل', pickup: 'التحميل', closes: 'يغلق', deliver_by: 'التسليم قبل', vehicles: 'المركبات', weight_each: 'الوزن لكل مركبة', goods: 'البضاعة', notes: 'ملاحظات', booking: 'الحجز', all_vehicles: 'لكل المركبات',
    accept_for: 'اقبل مقابل {money}', accept_title: 'قبول هذا الحجز؟', accept_text: 'تلتزم بتوفير المركبات في وقت التحميل. بعدها تختار سائقا ومركبة لكل طلب.', accept: 'اقبل الحجز', accepted: 'تم قبول الحجز. اختر الآن سائقا لكل طلب.', taken: 'سبقك ناقل آخر إلى قبوله', closed: 'هذا الحجز مغلق', back_find: 'عد إلى البحث عن عمل',
    need_driver: 'تحتاج سائقا', road: 'على الطريق', all: 'الكل', search: 'رقم الطلب أو السائق أو اللوحة', empty_need: 'كل الطلبات لها سائق.', empty_road: 'لا توجد شاحنة على الطريق الآن.', empty_all: 'لا توجد طلبات بعد. ابحث عن عمل واقبل حجزا.', empty_search: 'لا يوجد طلب مطابق.',
    order: 'الطلب', return_of: 'إرجاع الطلب {order}', is_return: 'إرجاع', driver: 'السائق', vehicle: 'المركبة', stops: 'المحطات', delivered_of: 'تم تسليم {a} من {b}', packages: 'الطرود', history: 'ما حدث', received_by: 'استلمها {name}', done_at: 'انتهت {t}', arrived_at: 'وصل {t}',
    assign: 'اختر السائق والمركبة', reassign: 'غير السائق أو المركبة', choose_driver: 'السائق', choose_vehicle: 'المركبة', send: 'أرسل إلى السائق', assigned_done: 'أرسل إلى السائق', free: 'متاح', no_drivers: 'لا يوجد سائق متاح. أضف سائقا أو فعله من الموقع.', no_vehicles: 'لا توجد مركبة من نوع {type} تحمل {kg}. أضف واحدة من الموقع.',
    zoom_in: 'تكبير', zoom_out: 'تصغير', whole: 'كل المملكة', map_label: 'خريطة الشاحنات. اضغط على شاحنة لترى طلبها.', close: 'إغلاق', now: 'آخر تحديث الآن', ago_min: 'آخر تحديث قبل {n} د', ago_hour: 'آخر تحديث قبل {n} س', no_point: 'لا يوجد موقع بعد',
    notifications: 'الإشعارات', read_all: 'تعليم الكل كمقروء', unread: 'جديد', no_news: 'لا يوجد شيء بعد. تظهر هنا أخبار حجوزاتك وطلباتك.', language: 'English', sign_out: 'تسجيل الخروج' },
});
export const t = words(carrierWords);

/** What a truck does now. */
export const events = words(both({
  en: { waiting: 'Waiting', to_pickup: 'To pickup', loading: 'Loading', in_transit: 'In transit', arriving: 'Arriving', unloading: 'Unloading', finished: 'Finished', cancelled: 'Cancelled' },
  ar: { waiting: 'بالانتظار', to_pickup: 'في الطريق إلى التحميل', loading: 'التحميل', in_transit: 'في الطريق', arriving: 'تقترب', unloading: 'التفريغ', finished: 'انتهت', cancelled: 'ملغاة' },
}));
export const states = words(both({
  en: { created: 'Needs a driver', assigned: 'Sent to the driver', driver_accepted: 'Driver accepted', loading: 'Loading', in_transit: 'In transit', delivered: 'Delivered', partly_delivered: 'Partly delivered', not_delivered: 'Not delivered', cancelled: 'Cancelled' },
  ar: { created: 'يحتاج سائقا', assigned: 'أرسل إلى السائق', driver_accepted: 'قبل السائق', loading: 'التحميل', in_transit: 'في الطريق', delivered: 'تم التسليم', partly_delivered: 'سلم جزئيا', not_delivered: 'لم يسلم', cancelled: 'ملغى' },
}));
export const vehicles = words(both({
  en: { flatbed: 'Flatbed', curtain: 'Curtain side', box: 'Box', reefer: 'Refrigerated', lowbed: 'Low bed', pickup: 'Pickup truck' },
  ar: { flatbed: 'سطحة', curtain: 'ستارة', box: 'صندوق مغلق', reefer: 'مبردة', lowbed: 'لوبد', pickup: 'وانيت' },
}));
export const history = words(both({
  en: { ev_created: 'Order made', ev_carrier_accepted: 'Carrier accepted', ev_assigned: 'Driver chosen: {driver}, {plate}', ev_reassigned: 'Driver changed: {driver}, {plate}', ev_driver_accepted: 'Driver accepted', ev_driver_declined: 'Driver declined: {reason}', ev_loading_started: 'Loading started', ev_left_pickup: 'Pickup finished: {stop}', ev_stop_delivered: 'Delivered at {stop} to {receivedBy}', ev_stop_failed: 'Could not deliver at {stop}', ev_return_created: 'Return started: {returnOrder}', ev_delivered: 'Order delivered', ev_partly_delivered: 'Order partly delivered', ev_not_delivered: 'Order not delivered', ev_cancelled: 'Cancelled: {reason}', ev_approaching: 'Near {place}', ev_arrived: 'Arrived at {place}', ev_departing: 'Leaving {place}', ev_left: 'Left {place}' },
  ar: { ev_created: 'أنشئ الطلب', ev_carrier_accepted: 'قبل الناقل', ev_assigned: 'تم اختيار السائق: {driver}، {plate}', ev_reassigned: 'تم تغيير السائق: {driver}، {plate}', ev_driver_accepted: 'قبل السائق', ev_driver_declined: 'رفض السائق: {reason}', ev_loading_started: 'بدأ التحميل', ev_left_pickup: 'انتهى التحميل: {stop}', ev_stop_delivered: 'تم التسليم في {stop} إلى {receivedBy}', ev_stop_failed: 'تعذر التسليم في {stop}', ev_return_created: 'بدأ الإرجاع: {returnOrder}', ev_delivered: 'تم تسليم الطلب', ev_partly_delivered: 'سلم الطلب جزئيا', ev_not_delivered: 'لم يسلم الطلب', ev_cancelled: 'ألغي: {reason}', ev_approaching: 'بالقرب من {place}', ev_arrived: 'وصلت إلى {place}', ev_departing: 'تغادر {place}', ev_left: 'غادرت {place}' },
}));
/** The kinds of news a carrier gets. */
export const news = both({
  en: { company_approved: 'Your company is approved', company_rejected: 'Your company was not approved: {reason}', booking_cancelled: 'Booking {booking} was cancelled: {reason}', driver_declined: 'The driver declined order {order}: {reason}', stop_failed: 'Order {order}: could not deliver at {stop}', return_created: 'Return {returnOrder} started for order {order}', return_priced: 'The return for order {order} has a price', document_expiring: 'A paper expires soon. Check it on the website.', other: 'Something changed. See the website.' },
  ar: { company_approved: 'تمت الموافقة على شركتك', company_rejected: 'لم تعتمد شركتك: {reason}', booking_cancelled: 'ألغي الحجز {booking}: {reason}', driver_declined: 'رفض السائق الطلب {order}: {reason}', stop_failed: 'الطلب {order}: تعذر التسليم في {stop}', return_created: 'بدأ الإرجاع {returnOrder} للطلب {order}', return_priced: 'تم تحديد سعر إرجاع الطلب {order}', document_expiring: 'مستند ينتهي قريبا. راجعه في الموقع.', other: 'حدث تغيير. راجع الموقع.' },
});
