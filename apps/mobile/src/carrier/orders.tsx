import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { app, useAction, useLoad } from '@/lib/app';
import { goBack } from '@/lib/back';
import { counted, PACKAGES } from '@/lib/i18n';
import { Button, c, Card, Drawer, EventLine, Input, Note, Row, Screen, StopRail, T, toneOf, type RailStop } from '@/ui';
import { Bar } from './bar';
import { canAssign, fitting, toneOfStatus } from './logic';
import { call, Fact, Facts, MenuButton, Pages, Problem, usePages, Way } from './parts';
import { events, history, states, t, TRIPS, vehicles } from './words';

const FILTERS = [['need', 'need_driver', { status: 'created' }, 'empty_need'], ['road', 'road', { active: true }, 'empty_road'], ['all', 'all', {}, 'empty_all']] as const;
export function Orders({ accepted }: { accepted?: boolean }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('need'), [typed, setTyped] = useState(''), [search, setSearch] = useState('');
  useEffect(() => { const w = setTimeout(() => setSearch(typed.trim()), 300); return () => clearTimeout(w); }, [typed]);
  const [, , params, empty] = FILTERS.find((f) => f[0] === filter)!, pages = usePages('/orders', { ...params, search });
  return (
    <Screen title={t('orders')} end={<MenuButton />} scroll={false} action={<Bar at="/orders" />}>
      <Pages pages={pages} empty={t(search ? 'empty_search' : empty)} id={(o) => o.id}
        head={<>
          {accepted && <Note kind="good">{t('accepted')}</Note>}
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{FILTERS.map(([key, word]) => <Button key={key} small look={key === filter ? 'ink' : 'sheet'} onPress={() => setFilter(key)}>{t(word)}</Button>)}</View>
          <Input label={t('search')} value={typed} onChange={setTyped} autoCorrect={false} autoCapitalize="characters" />
        </>}
        render={(o) => (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/orders/${o.id}`)}>
            <Card style={{ gap: 8 }}>
              <T weight="bold" ltr>{o.number}</T>
              {o.kind === 'return' && <T size="small" color={c.warning}>{t('return_of', { order: o.parentNumber ?? '' })}</T>}
              <Way from={o.from} to={o.to} stops={o.stops} size="strong" />
              <EventLine type={toneOfStatus(o.status)} text={states(o.status)} />
              {o.driverName && <T size="small" color={c.inkSoft}>{`${o.driverName} · ${o.plate ?? ''}`}</T>}
            </Card>
          </Pressable>)} />
    </Screen>);
}

export function OrderScreen({ id }: { id: string }) {
  const order = useLoad('/orders/{id}', { id }, 10_000), o = order.data, timeline = useLoad('/orders/{id}/timeline', { id }, 30_000), [assign, setAssign] = useState(false), [done, setDone] = useState(false);
  const reload = useCallback(() => Promise.all([order.reload(), timeline.reload()]), [order.reload, timeline.reload]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const active = !!o && ['driver_accepted', 'loading', 'in_transit'].includes(o.status), delivered = o?.packages.filter((p) => p.deliveryStatus === 'delivered').length ?? 0;
  return (
    <Screen title={<T size="heading" weight="bold" ltr>{o?.number ?? ''}</T>} onBack={() => goBack('/orders')}
      action={o && canAssign(o) && <Button look="main" icon="truck" onPress={() => setAssign(true)}>{t(o.driver ? 'reassign' : 'assign')}</Button>}>
      <Problem error={order.error} retry={reload} />
      {done && <Note kind="good">{t('assigned_done')}</Note>}
      {o && <>
        {o.parentOrder && <Note>{t('return_of', { order: o.parentOrder.number })}</Note>}
        <Card style={{ gap: 14 }}>
          <EventLine big type={active ? o.event.type : toneOfStatus(o.status)} text={active ? events(o.event.type) : states(o.status)} />
          <StopRail tone={toneOf(active ? o.event.type : toneOfStatus(o.status))} current={active ? o.event.stopId : null} stops={o.stops} render={(x) => {
            const s = o.stops.find((y) => y.id === x.id)!, packs = o.packages.filter((p) => (s.kind === 'pickup' ? p.pickupStopId : p.deliveryStopId) === s.id).length;
            return (
              <View style={{ gap: 2 }}>
                <T size="small" color={c.inkSoft}>{s.address}</T>
                <T size="small" color={c.inkSoft}>{[counted(packs, app.locale, PACKAGES), s.completedAt ? t('done_at', { t: app.f.when(s.completedAt) }) : s.arrivedAt ? t('arrived_at', { t: app.f.when(s.arrivedAt) }) : ''].filter(Boolean).join(' · ')}</T>
                {s.receivedBy && <T size="small" color={c.inkSoft}>{t('received_by', { name: s.receivedBy })}</T>}
              </View>);
          }} />
        </Card>
        {o.driver && <Card style={{ gap: 12 }}>
          <Facts><Fact label={t('driver')}>{o.driver.fullName}</Fact>{o.vehicle && <Fact label={t('vehicle')} ltr>{o.vehicle.plate}</Fact>}</Facts>
          <Button icon="phone" onPress={() => call(o.driver!.phone)}>{t('call', { name: o.driver.fullName })}</Button>
        </Card>}
        <Card><Facts>
          <Fact label={t('packages')}>{t('delivered_of', { a: delivered, b: o.packages.length })}</Fact>
          <Fact label={t('pickup')}>{app.f.when(o.pickupAt)}</Fact>
          <Fact label={t('goods')}>{o.goodsDescription}</Fact>
          <Fact label={t('weight_each')}>{app.f.kg(o.weightKg)}</Fact>
          {o.notes && <Fact label={t('notes')}>{o.notes}</Fact>}
        </Facts></Card>
        {!!timeline.data?.items.length && <><T size="title" weight="medium">{t('history')}</T>
          <Card pad={false}>{[...timeline.data.items].reverse().map((e, i) => <Row key={i} first={!i} title={<T size="body" weight={e.source === 'gps' ? 'regular' : 'medium'}>{history(`ev_${e.type}` as 'ev_created', { ...(e.data as Record<string, string>), place: e.place ?? '' })}</T>} sub={app.f.when(e.occurredAt)} />)}</Card></>}
        <Assign order={o} open={assign} onClose={() => setAssign(false)} onDone={async () => { setAssign(false); setDone(true); await reload(); }} />
      </>}
    </Screen>);
}

function Choice({ title, sub, on, onPress, ltr }: { title: string; sub: string; on: boolean; onPress: () => void; ltr?: boolean }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={onPress}>
      <Card pad={false} style={{ backgroundColor: on ? c.accentSoft : c.control }}><Row first title={<T weight="medium" ltr={ltr}>{title}</T>} sub={sub} icon={on ? 'check' : undefined} tone={c.accent} /></Card>
    </Pressable>);
}
/** A free driver and a truck that fits. Both lists show only what is possible. */
function Assign({ order: o, open, onClose, onDone }: { order: NonNullable<ReturnType<typeof useLoad<'/orders/{id}'>>['data']>; open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const drivers = useLoad(open ? '/drivers/available' : null), trucks = useLoad(open ? '/vehicles' : null, { active: true, limit: 100 }), [driverId, setDriver] = useState(''), [vehicleId, setVehicle] = useState('');
  const fit = trucks.data && fitting(trucks.data.items, o);
  const save = useAction(async () => { await api.post('/orders/{id}/assign', { driverId, vehicleId }, { id: o.id }); await onDone(); });
  return (
    <Drawer open={open} onClose={onClose} title={t('assign')}>
      <Problem error={drivers.error ?? trucks.error} retry={() => Promise.all([drivers.reload(), trucks.reload()])} />
      <T size="title" weight="medium">{t('choose_driver')}</T>
      {drivers.data?.items.map((d) => <Choice key={d.id} title={d.fullName} sub={d.assignedCount ? counted(d.assignedCount, app.locale, TRIPS) : t('free')} on={driverId === d.id} onPress={() => setDriver(d.id)} />)}
      {drivers.data && !drivers.data.items.length && <Note kind="warn">{t('no_drivers')}</Note>}
      <T size="title" weight="medium">{t('choose_vehicle')}</T>
      {fit?.map((v) => <Choice key={v.id} title={v.plate} ltr sub={`${vehicles(v.type)}, ${app.f.kg(v.capacityKg)}`} on={vehicleId === v.id} onPress={() => setVehicle(v.id)} />)}
      {fit && !fit.length && <Note kind="warn">{t('no_vehicles', { type: vehicles(o.vehicleType as 'box'), kg: app.f.kg(o.weightKg) })}</Note>}
      {save.error && <Note kind="bad">{save.error}</Note>}
      <Button look="main" busy={save.busy} disabled={!driverId || !vehicleId} onPress={() => { void save.go(); }}>{t('send')}</Button>
    </Drawer>);
}
