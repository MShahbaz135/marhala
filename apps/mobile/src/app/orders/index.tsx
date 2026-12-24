import { useLocalSearchParams } from 'expo-router';
import { Orders } from '@/carrier/orders';
import { CarrierOnly } from '@/carrier/parts';
export default function Page() { const { accepted } = useLocalSearchParams<{ accepted?: string }>(); return <CarrierOnly><Orders accepted={!!accepted} /></CarrierOnly>; }
