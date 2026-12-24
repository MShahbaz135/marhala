import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';
import { app, changeLanguage, nameOf, outbox, useLoad, useOutbox, useSession } from '@/lib/app';
import { goBack } from '@/lib/back';
import { fake } from '@/lib/fake';
import { Card, Note, Row, Screen, T, c } from '@/ui';
import { t, useTrip } from './trip';

export function MenuScreen() {
  const { me, signOut, online } = useSession(), { order, replace } = useTrip(), box = useOutbox(), support = useLoad('/support').data, [now, setNow] = useState(fake.get()), [warn, setWarn] = useState(false);
  const pretend = (p: { lat: number; lng: number } | null) => { fake.set(p); setNow(p); replace(); goBack(); };
  return (
    <Screen title={me?.fullName ?? t('menu')} sub={nameOf(me?.company)} onBack={() => goBack()}>
      {warn && <Note kind="bad">{t('sign_out_warn')}</Note>}
      <Card pad={false}>
        <Row first icon="globe" title={t('language')} onPress={() => changeLanguage(app.locale === 'ar' ? 'en' : 'ar')} />
        {support?.supportPhone ? <Row icon="phone" title={t('support')} sub={support.supportPhone} onPress={() => { void Linking.openURL(`tel:${support.supportPhone}`); }} /> : null}
        <Row icon="exit" title={t('sign_out')} onPress={async () => { if (box.waiting.length && !(online && await outbox.flush())) { setWarn(true); return; } await signOut(); router.replace('/login'); }} />
      </Card>
      {fake.allowed && order && <Card pad={false}><Row first icon="place" title={t('test')} sub={t('test_text')} />{order.stops.map((s) => <Row key={s.id} title={`${s.seq}. ${s.name}`} icon={now?.lat === s.lat && now.lng === s.lng ? 'check' : undefined} tone={c.accent} onPress={() => pretend(s)} />)}<Row title={t('test_real')} icon={now ? undefined : 'check'} tone={c.accent} onPress={() => pretend(null)} /></Card>}
      <T size="tiny" color={c.inkSoft} center>{t('version', { v: Constants.expoConfig?.version ?? '' })}</T>
    </Screen>);
}
