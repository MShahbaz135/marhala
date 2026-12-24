import { MenuScreen } from '@/driver/menu';
import { CarrierMenu } from '@/carrier/menu';
import { useSession } from '@/lib/app';
export default function Page() { return useSession().me?.role === 'driver' ? <MenuScreen /> : <CarrierMenu />; }
