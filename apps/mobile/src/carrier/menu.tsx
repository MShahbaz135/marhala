import Constants from 'expo-constants';
import { router } from 'expo-router';
import { app, changeLanguage, nameOf, useSession } from '@/lib/app';
import { goBack } from '@/lib/back';
import { Card, Row, Screen, T, c } from '@/ui';
import { isCarrier } from './logic';
import { UseWebsite } from './parts';
import { t } from './words';

export function CarrierMenu() {
  const { me, signOut } = useSession();
  if (!me || !isCarrier(me.role)) return <UseWebsite />;
  return (
    <Screen title={me.fullName} sub={nameOf(me.company)} onBack={() => goBack()}>
      <Card pad={false}>
        {me.company?.status === 'approved' && <Row first icon="bell" title={t('notifications')} onPress={() => router.push('/notifications')} />}
        <Row first={me.company?.status !== 'approved'} icon="globe" title={t('language')} onPress={() => changeLanguage(app.locale === 'ar' ? 'en' : 'ar')} />
        <Row icon="exit" title={t('sign_out')} onPress={async () => { await signOut(); router.replace('/login'); }} />
      </Card>
      <T size="tiny" color={c.inkSoft} center>{`v${Constants.expoConfig?.version ?? ''}`}</T>
    </Screen>);
}
