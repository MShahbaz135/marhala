import { VehiclePage } from '@/features/fleet/vehicles';
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <VehiclePage id={(await params).id} />; }
