import { BookingPage } from '@/features/bookings/detail';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <BookingPage id={(await params).id} />; }
