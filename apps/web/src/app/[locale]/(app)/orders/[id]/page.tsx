import { OrderPage } from '@/features/orders/detail';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <OrderPage id={(await params).id} />; }
