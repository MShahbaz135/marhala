import { Redirect } from 'expo-router';
import { useSession } from '@/lib/app';
import { DriverHome } from '@/driver/home';
import { CarrierHome } from '@/carrier/home';
import { isCarrier } from '@/carrier/logic';
import { UseWebsite } from '@/carrier/parts';
export default function Page() { const { me } = useSession(); return !me ? <Redirect href="/login" /> : me.role === 'driver' ? <DriverHome /> : isCarrier(me.role) ? <CarrierHome /> : <UseWebsite />; }
