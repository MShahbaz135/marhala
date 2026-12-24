import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { app, nameOf, useLoad, useSession } from '@/lib/app';
import { Button, c, Card, EventLine, Row, Screen, T } from '@/ui';
import { Bar } from './bar';
import { heading, type Live } from './logic';
import { MenuButton, Problem } from './parts';
import { events, t } from './words';

/** The first screen of a dispatcher: what needs you, and where the trucks are. */
export function CarrierHome() {
  const { me } = useSession();
  return me?.company?.status === 'approved' ? <Today /> : <NotApproved />;
}
function NotApproved() {
  const { me, reload } = useSession(), [busy, setBusy] = useState(false), rejected = me?.company?.status === 'rejected';
  // The approval comes from the office, so this screen looks again by itself.
  useEffect(() => { const x = setInterval(() => { void reload(); }, 15_000); return () => clearInterval(x); }, [reload]);
  return (
    <Screen title={nameOf(me?.company)} end={<MenuButton />} refresh={<RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await reload(); setBusy(false); }} />}>
      <Card style={{ gap: 10 }}>
        <T size="page" weight="medium" color={rejected ? c.danger : c.warning}>{t(rejected ? 'rejected_title' : 'pending_title')}</T>
        <T>{rejected ? t('rejected_text', { reason: me?.company?.rejectionReason ?? '–' }) : t('pending_text')}</T>
        <T color={c.inkSoft}>{t('docs_on_web')}</T>
      </Card>
    </Screen>);
}
function Today() {
  const { me } = useSession(), board = useLoad('/dashboard', undefined, 30_000), live = useLoad('/tracking/live', undefined, 10_000), [busy, setBusy] = useState(false);
  const counts = board.data?.counts, trucks = live.data?.items, both = useCallback(() => Promise.all([board.reload(), live.reload()]), [board.reload, live.reload]);
  useFocusEffect(useCallback(() => { void both(); }, [both]));
  const rows = counts && ([['without_driver', counts.ordersWithoutDriver, 'truck', () => router.replace('/orders')], ['to_accept', counts.bookingsToBrowse, 'search', () => router.replace('/browse')], ['free_drivers', counts.driversFree, 'people', undefined], ['expiring', counts.documentsExpiring, 'file', undefined]] as const);
  return (
    <Screen title={t('today')} sub={nameOf(me?.company)} end={<MenuButton />} action={<Bar at="/" />} refresh={<RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await both(); setBusy(false); }} />}>
      <Problem error={board.error ?? live.error} retry={both} />
      {rows && <><T size="title" weight="medium">{t('needs_you')}</T>
        <Card pad={false}>{rows.map(([word, n = 0, icon, go], i) => <Row key={word} first={!i} icon={icon} tone={word === 'expiring' && n ? c.warning : c.inkSoft} title={t(word)} sub={word === 'expiring' && n ? t('on_web') : undefined} onPress={go} end={<T size="page" weight="light">{n}</T>} />)}</Card></>}
      {trucks && <><T size="title" weight="medium">{t('on_road')}</T>
        <Card pad={false}>{trucks.length ? trucks.map((x, i) => <Truck key={x.orderId} truck={x} first={!i} />) : <View style={{ padding: 20 }}><T color={c.inkSoft}>{t('none_on_road')}</T></View>}</Card></>}
    </Screen>);
}
function Truck({ truck: x, first }: { truck: Live; first: boolean }) {
  const { stop, eta } = heading(x);
  return (
    <Row first={first} onPress={() => router.push(`/orders/${x.orderId}`)}
      title={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><T weight="bold" ltr>{x.number}</T><T color={c.inkSoft}>{x.driverName}</T></View>}
      sub={<View style={{ gap: 2 }}><EventLine type={x.event.type} text={`${events(x.event.type)}${stop ? ` · ${stop.name}` : ''}`} />{eta && <T size="small" color={c.inkSoft}>{t('arrives', { t: app.f.when(eta) })}</T>}</View>} />);
}
