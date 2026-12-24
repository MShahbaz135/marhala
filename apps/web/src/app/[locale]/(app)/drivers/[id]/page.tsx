import { DriverPage } from '@/features/fleet/drivers';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <DriverPage id={(await params).id} />; }
