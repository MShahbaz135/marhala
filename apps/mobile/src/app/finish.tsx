import { Redirect } from 'expo-router';
import { FinishScreen } from '@/driver/finish';
import { useSession } from '@/lib/app';
export default function Page() { return useSession().me?.role === 'driver' ? <FinishScreen /> : <Redirect href="/" />; }
