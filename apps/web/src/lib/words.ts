import { both } from './i18n';

/** Words that several screens share. A screen's own texts live next to that screen. */
export const common = both({
  en: {
    not_csv: 'This is not a CSV file. In Excel, choose “Save as” and then “CSV UTF-8”.', kg: 'kg', sar: 'SAR', find_person: 'Name, phone or company', find_company: 'Company name', find_message: 'Phone or email', save: 'Save', add: 'Add', edit: 'Change', remove: 'Remove', cancel: 'Cancel', close: 'Close', next: 'Continue', back: 'Back', all: 'All', yes: 'Yes', no: 'No', none: 'None', search: 'Search', clear: 'Clear', open: 'Open', saved: 'Saved', send: 'Send', copy: 'Copy', print: 'Print', download: 'Download', done: 'Done',
    name: 'Name', name_en: 'Name in English', name_ar: 'Name in Arabic', phone: 'Phone', email: 'Email', city: 'City', address: 'Address', status: 'State', date: 'Date', created: 'Made', updated: 'Updated', notes: 'Notes', reason: 'Reason', from: 'From', to: 'To', total: 'Total', number: 'Number', kind: 'Kind', expires: 'Expires', person: 'Person', company: 'Company',
    booking: 'Booking', bookings: 'Bookings', order: 'Order', orders: 'Orders', shipper: 'Shipper', carrier: 'Carrier', driver: 'Driver', drivers: 'Drivers', vehicle: 'Vehicle', vehicles: 'Vehicles', product: 'Product', products: 'Products', place: 'Place', places: 'Places', packages: 'Packages', stops: 'Stops', goods: 'Goods', weight: 'Weight', plate: 'Plate', route: 'Route', price: 'Price', invoices: 'Invoices',
    pickup: 'Pickup', delivery: 'Delivery', return: 'Return', return_of: 'Return of {order}', stop_n: 'Stop {a} of {b}', pickup_time: 'Pickup time', pickup_date: 'Pickup date and time', and_more: 'and {n} more', more_stops: '{n|more stop|more stops}', closes_at: 'Closes', your_pay: 'Your pay', freight: 'Freight', vat: 'VAT', margin: 'Platform margin', carrier_pay: 'Carrier pay', no_price: 'Our team sets the price',
  },
  ar: {
    not_csv: 'هذا ليس ملف CSV. في Excel اختر «حفظ باسم» ثم «CSV UTF-8».', kg: 'كغم', sar: 'ر.س', find_person: 'الاسم أو الجوال أو الشركة', find_company: 'اسم الشركة', find_message: 'الجوال أو البريد الإلكتروني', save: 'حفظ', add: 'إضافة', edit: 'تعديل', remove: 'حذف', cancel: 'إلغاء', close: 'إغلاق', next: 'متابعة', back: 'رجوع', all: 'الكل', yes: 'نعم', no: 'لا', none: 'لا يوجد', search: 'بحث', clear: 'مسح', open: 'فتح', saved: 'تم الحفظ', send: 'إرسال', copy: 'نسخ', print: 'طباعة', download: 'تنزيل', done: 'تم',
    name: 'الاسم', name_en: 'الاسم بالإنجليزية', name_ar: 'الاسم بالعربية', phone: 'الجوال', email: 'البريد الإلكتروني', city: 'المدينة', address: 'العنوان', status: 'الحالة', date: 'التاريخ', created: 'أنشئ', updated: 'آخر تحديث', notes: 'ملاحظات', reason: 'السبب', from: 'من', to: 'إلى', total: 'الإجمالي', number: 'الرقم', kind: 'النوع', expires: 'ينتهي في', person: 'الشخص', company: 'الشركة',
    booking: 'الحجز', bookings: 'الحجوزات', order: 'الطلب', orders: 'الطلبات', shipper: 'الشاحن', carrier: 'الناقل', driver: 'السائق', drivers: 'السائقون', vehicle: 'المركبة', vehicles: 'المركبات', product: 'المنتج', products: 'المنتجات', place: 'الموقع', places: 'المواقع', packages: 'الطرود', stops: 'المحطات', goods: 'البضاعة', weight: 'الوزن', plate: 'اللوحة', route: 'المسار', price: 'السعر', invoices: 'الفواتير',
    pickup: 'تحميل', delivery: 'تسليم', return: 'إرجاع', return_of: 'إرجاع الطلب {order}', stop_n: 'المحطة {a} من {b}', pickup_time: 'وقت التحميل', pickup_date: 'تاريخ ووقت التحميل', and_more: 'و{n} أخرى', more_stops: '{n|محطة أخرى|محطتان أخريان|محطات أخرى|محطة أخرى|محطة أخرى}', closes_at: 'يغلق', your_pay: 'مستحقاتك', freight: 'أجرة النقل', vat: 'ضريبة القيمة المضافة', margin: 'هامش المنصة', carrier_pay: 'أجرة الناقل', no_price: 'سيحدد فريقنا السعر',
  },
});
/** What a truck does now. The keys are the `event.type` values of the API. */
export const events = both({
  en: { waiting: 'Waiting for the driver', to_pickup: 'To pickup', loading: 'Loading', in_transit: 'In transit', arriving: 'Arriving', unloading: 'Unloading', finished: 'Finished', cancelled: 'Cancelled' },
  ar: { waiting: 'بانتظار السائق', to_pickup: 'إلى التحميل', loading: 'التحميل', in_transit: 'في الطريق', arriving: 'تقترب', unloading: 'التفريغ', finished: 'انتهت', cancelled: 'ملغى' },
});
export const orderStates = both({
  en: { created: 'Needs a driver', assigned: 'Waiting for the driver', driver_accepted: 'To pickup', loading: 'Loading', in_transit: 'In transit', delivered: 'Delivered', partly_delivered: 'Partly delivered', not_delivered: 'Not delivered', cancelled: 'Cancelled' },
  ar: { created: 'يحتاج إلى سائق', assigned: 'بانتظار السائق', driver_accepted: 'إلى التحميل', loading: 'التحميل', in_transit: 'في الطريق', delivered: 'تم التسليم', partly_delivered: 'تسليم جزئي', not_delivered: 'لم يسلم', cancelled: 'ملغى' },
});
export const bookingStates = both({
  en: { needs_price: 'Waiting for a price', open: 'Open for carriers', accepted: 'Accepted', in_progress: 'On the way', completed: 'Finished', cancelled: 'Cancelled' },
  ar: { needs_price: 'بانتظار السعر', open: 'مفتوح للناقلين', accepted: 'مقبول', in_progress: 'قيد التنفيذ', completed: 'منته', cancelled: 'ملغى' },
});
export const packageStates = both({
  en: { pending: 'Not scanned', loaded: 'Loaded', not_loaded: 'Not loaded', delivered: 'Delivered', damaged: 'Damaged', refused: 'Refused', wrong_item: 'Wrong item', missing: 'Missing', undelivered: 'Not delivered' },
  ar: { pending: 'لم يمسح', loaded: 'محمل', not_loaded: 'لم يحمل', delivered: 'تم التسليم', damaged: 'تالف', refused: 'مرفوض', wrong_item: 'صنف خاطئ', missing: 'مفقود', undelivered: 'لم يسلم' },
});
export const vehicleTypes = both({
  en: { flatbed: 'Flatbed', curtain: 'Curtain side', box: 'Box', reefer: 'Refrigerated', lowbed: 'Lowbed', pickup: 'Small pickup' },
  ar: { flatbed: 'سطحة', curtain: 'ستارة', box: 'صندوق', reefer: 'مبردة', lowbed: 'لوبد', pickup: 'بيك أب' },
});
export const companyStates = both({ en: { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Not approved' }, ar: { pending: 'بانتظار الموافقة', approved: 'معتمدة', rejected: 'غير معتمدة' } });
