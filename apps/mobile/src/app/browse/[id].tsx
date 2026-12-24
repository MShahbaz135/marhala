import { useLocalSearchParams } from 'expo-router';
import { OpenBooking } from '@/carrier/find';
import { CarrierOnly } from '@/carrier/parts';
export default function Page() { const { id } = useLocalSearchParams<{ id: string }>(); return <CarrierOnly><OpenBooking id={id} /></CarrierOnly>; }
