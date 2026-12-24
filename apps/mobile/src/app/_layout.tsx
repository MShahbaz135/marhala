import { theme } from '@freight/brand';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { needsRestart, restart, SessionProvider, useSession } from '@/lib/app';
import { TripProvider } from '@/driver/trip';

void SplashScreen.preventAutoHideAsync();
export default function Root() {
  const [fonts, problem] = useFonts({ 'Alexandria-Light': require('@freight/brand/fonts/Alexandria-Light.ttf'), 'Alexandria-Regular': require('@freight/brand/fonts/Alexandria-Regular.ttf'), 'Alexandria-Medium': require('@freight/brand/fonts/Alexandria-Medium.ttf'), 'Alexandria-SemiBold': require('@freight/brand/fonts/Alexandria-SemiBold.ttf') });
  useEffect(() => { if (needsRestart) restart(); }, []); // the first start in Arabic turns the whole app around
  if (!fonts && !problem) return null;
  return <SafeAreaProvider><StatusBar style="dark" /><SessionProvider><Pages /></SessionProvider></SafeAreaProvider>;
}
function Pages() {
  const { me, ready } = useSession();
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;
  const pages = <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.color.ground } }} />;
  return me?.role === 'driver' ? <TripProvider>{pages}</TripProvider> : pages;
}
