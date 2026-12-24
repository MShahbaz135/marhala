import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, RefreshControl, View } from 'react-native';
import { app, outbox, useAction, useOutbox, useSession } from '@/lib/app';
import { api, type Order } from '@/lib/api';
import { counted, PACKAGES } from '@/lib/i18n';
import { isAt, isReady, metresBetween, packsAt, type Stop } from '@/lib/trip';
import { Button, c, Card, Drawer, EventLine, Icon, Input, Note, Row, Screen, StopRail, T, toneOf } from '@/ui';
import { Status, Toast } from './status';
import { t, useTrip } from './trip';

const packs = (n: number) => counted(n, app.locale, PACKAGES);
const wayTo = (s: { lat: number; lng: number }) => { void Linking.openURL(Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${s.lat},${s.lng}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=driving`); };
/** "What do I do now?" One place, one thing to do, one big button. */
export function DriverHome() {
  const trip = useTrip(), { order, step, here, waiting, loaded, doneOffline, goTo } = trip, [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  const refresh = <RefreshControl refreshing={busy} onRefresh={async () => { setBusy(true); await outbox.flush(); await trip.reload(); setBusy(false); }} />, menu = <Button small look="sheet" icon="menu" label={t('menu')} onPress={() => router.push('/menu')} />;
  if (!order || step.do === 'none') return (
    <Screen title={t(waiting.length ? 'new_trip' : 'no_trip')} end={menu} refresh={refresh}>
      <Status />
      {doneOffline ? <Note kind="good">{t(outbox.view.waiting.length ? 'trip_done_offline' : 'trip_done')}</Note> : loaded && !waiting.length && <Card><T color={c.inkSoft}>{t('no_trip_text')}</T></Card>}
      {waiting.map((o) => <Offer key={o.id} order={o} first />)}<Toast />
    </Screen>);
  const { stop } = step, there = step.do !== 'drive', pickup = stop.kind === 'pickup', type = there ? (pickup ? 'loading' : 'unloading') : pickup ? 'to_pickup' : here && metresBetween(here, stop) <= stop.outerRadiusM ? 'arriving' : 'in_transit', n = order.stops.indexOf(stop) + 1, mine = packsAt(order, stop).length;
  return (
    <Screen end={menu} refresh={refresh} title={<View><T size="heading" weight="bold" ltr>{order.number}</T>{order.stops.length > 2 && <T size="small" color={c.inkSoft}>{t('stop_n', { a: n, b: order.stops.length })}</T>}</View>}
      action={<>
        {step.do === 'drive' ? <Button look="main" icon="map" onPress={() => wayTo(stop)}>{t('navigate')}</Button> : step.do === 'scan' ? <Button look="main" icon="product" onPress={() => router.push('/scan')}>{t('scan_load', { n: step.left })}</Button> : <Button look="main" icon="check" onPress={() => router.push('/finish')}>{t(pickup ? 'finish_pickup' : 'finish_delivery')}</Button>}
        {there && !pickup && step.left === step.total && <Button look="sheet" onPress={() => router.push('/fail')}>{t('cannot')}</Button>}
      </>}>
      <Status />
      {order.kind === 'return' && <Note><T weight="medium" size="body">{t('return_trip', { order: order.parentOrder?.number ?? '' })}. </T>{t('return_text')}</Note>}
      <Card><View style={{ gap: 14 }}>
        <EventLine big type={type} text={t(type)} />
        <View style={{ gap: 2 }}><T color={c.inkSoft}>{t(step.do === 'drive' ? (pickup ? 'drive_pickup' : 'drive_delivery') : step.do === 'scan' ? (pickup ? 'load_here' : 'unload_here') : pickup ? 'ready_pickup' : 'ready_delivery')}</T><T size="page" weight="medium">{stop.name}</T><T color={c.inkSoft}>{stop.address}</T></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}><Fact icon="place" text={!here ? t('no_place') : isAt(here, stop) ? t('here') : t('away', { d: app.f.distance(metresBetween(here, stop)) })} /><Fact icon="product" text={packs(mine)} /></View>
        {!!stop.failedAttempts && <Note kind="warn">{t('failed_once')}</Note>}
        {stop.receiverPhone && <Button icon="phone" onPress={() => { void Linking.openURL(`tel:${stop.receiverPhone}`); }}>{`${t('call')} ${stop.receiverName ?? ''}`.trim()}</Button>}
      </View></Card>
      <Card pad={false}><Row first icon="order" title={t('stops')} sub={order.goodsDescription} onPress={() => setAll(true)} /></Card>
      {waiting.map((o) => <Offer key={o.id} order={o} />)}
      <Drawer open={all} onClose={() => setAll(false)} title={t('stops')}><StopRail tone={toneOf(type)} current={stop.id} stops={order.stops} render={(s) => { const x = s as Stop; return <View><T size="small" color={c.inkSoft}>{x.address}</T><T size="small" color={c.inkSoft}>{packs(packsAt(order, x).length)}</T>{x.status === 'pending' && x.id !== stop.id && isReady(order, x) && <View style={{ alignSelf: 'flex-start', marginTop: 8 }}><Button small icon="map" onPress={() => { goTo(x.id); setAll(false); }}>{t('go_first')}</Button></View>}</View>; }} /></Drawer>
      <Toast />
    </Screen>);
}
const Fact = ({ icon, text }: { icon: 'place' | 'product'; text: string }) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name={icon} size={20} color={c.inkSoft} /><T weight="medium">{text}</T></View>;

/** A trip that waits for a yes or no. Needs a connection, because another driver may get it. */
function Offer({ order: o, first }: { order: Order; first?: boolean }) {
  const trip = useTrip(), { online } = useSession(), [open, setOpen] = useState(false), [why, setWhy] = useState('');
  const yes = useAction(async () => { await api.post('/driver/orders/{id}/accept', undefined, { id: o.id }); await trip.reload(); }), no = useAction(async () => { await api.post('/driver/orders/{id}/decline', { reason: why.trim() }, { id: o.id }); setOpen(false); await trip.reload(); });
  return (
    <Card><View style={{ gap: 14 }}>
      {!first && <T weight="medium">{t('new_trip')}</T>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><T ltr weight="bold">{o.number}</T><T color={c.inkSoft}>{t('pickup_at', { t: app.f.when(o.pickupAt) })}</T></View>
      <StopRail tone={toneOf('in_transit')} stops={o.stops} render={(s) => <T size="small" color={c.inkSoft}>{(s as Stop).address}</T>} />
      <T color={c.inkSoft}>{o.goodsDescription}, {app.f.kg(o.weightKg)}, {packs(o.packages.length)}</T>
      {yes.error && <Note kind="bad">{yes.error}</Note>}
      {first ? <View style={{ gap: 10 }}><Button look="main" busy={yes.busy} disabled={!online} onPress={() => { void yes.go(); }}>{t('accept')}</Button><Button look="plain" disabled={!online} onPress={() => setOpen(true)}>{t('decline')}</Button></View> : <T size="small" color={c.inkFaint}>{t('accept_later')}</T>}
      <Drawer open={open} onClose={() => setOpen(false)} title={t('decline_why')}><Input label={t('note')} value={why} onChange={setWhy} multiline autoFocus error={no.error} /><Button look="main" busy={no.busy} disabled={why.trim().length < 2} onPress={() => { void no.go(); }}>{t('send')}</Button></Drawer>
    </View></Card>);
}
