import { Redirect } from 'expo-router';
import { ScanScreen } from '@/driver/scan';
import { useSession } from '@/lib/app';
export default function Page() { return useSession().me?.role === 'driver' ? <ScanScreen /> : <Redirect href="/" />; }
