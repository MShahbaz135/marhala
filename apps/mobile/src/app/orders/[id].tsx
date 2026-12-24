import { useLocalSearchParams } from 'expo-router';
import { OrderScreen } from '@/carrier/orders';
import { CarrierOnly } from '@/carrier/parts';
export default function Page() { const { id } = useLocalSearchParams<{ id: string }>(); return <CarrierOnly><OrderScreen id={id} /></CarrierOnly>; }
