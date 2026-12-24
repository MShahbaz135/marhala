import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { app, useAction, useLoad } from '@/lib/app';
import { goBack } from '@/lib/back';
import { Button, c, Card, Drawer, Note, Screen, StopRail, T, toneOf, type RailStop } from '@/ui';
import { Bar } from './bar';
import { Fact, Facts, MenuButton, Pages, Pill, Problem, usePages, Way } from './parts';
import { t, vehicles } from './words';

export function FindWork() {
  const pages = usePages('/bookings/open');
  return (
    <Screen title={t('find')} end={<MenuButton />} scroll={false} action={<Bar at="/browse" />}>
      <Pages pages={pages} empty={t('empty_open')} id={(b) => b.id} render={(b) => (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/browse/${b.id}`)}>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><T weight="bold" ltr>{b.number}</T>{b.isUrgent && <Pill text={t('urgent')} />}</View>
            <Way from={b.stops[0]!.name} to={b.stops.at(-1)!.name} stops={b.stops.length} />
            <Facts>
              <Fact label={t('pickup')}>{app.f.when(b.pickupAt)}</Fact>
              <Fact label={t('vehicles')}>{`${b.vehicleCount} × ${vehicles(b.vehicleType)}`}</Fact>
              <Fact label={t('weight_each')}>{app.f.kg(b.weightKg)}</Fact>
            </Facts>
            <View><T size="small" color={c.inkSoft}>{t('your_pay')}</T><T size="page" weight="medium">{app.f.money(b.price.carrierHalalas)}</T></View>
          </Card>
        </Pressable>)} />
    </Screen>);
}

const GONE = ['already_taken', 'booking_closed', 'not_found'];
export function OpenBooking({ id }: { id: string }) {
  const booking = useLoad('/bookings/{id}', { id }), b = booking.data, [asking, setAsking] = useState(false), [gone, setGone] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { void booking.reload(); }, [booking.reload]));
  const accept = useAction(async () => {
    try { await api.post('/bookings/{id}/accept', undefined, { id }); } catch (e) {
      // Another carrier was faster, or the time is over. Nothing to try again.
      if (!(e instanceof ApiError && GONE.includes(e.code))) throw e;
      setAsking(false); setGone(t(e.code === 'already_taken' ? 'taken' : 'closed')); return;
    }
    setAsking(false); router.replace('/orders?accepted=1');
  });
  const open = b?.status === 'open' && !gone, money = app.f.money(b?.price.carrierHalalas);
  return (
    <Screen title={b?.number ?? t('booking')} onBack={() => goBack('/browse')}
      action={gone || (b && !open) ? <Button look="main" onPress={() => router.replace('/browse')}>{t('back_find')}</Button> : b && <Button look="main" onPress={() => { accept.setError(null); setAsking(true); }}>{t('accept_for', { money })}</Button>}>
      {gone ? <Note kind="warn">{gone}</Note> : b && !open && <Note kind="warn">{t('closed')}</Note>}
      <Problem error={b ? null : booking.error} retry={booking.reload} />
      {b && <>
        <Card style={{ gap: 4 }}>
          <T size="small" color={c.inkSoft}>{t('your_pay')}</T><T size="page" weight="medium" lines={1}>{money}</T>
          {b.vehicleCount > 1 && <T size="small" color={c.inkSoft}>{t('all_vehicles')}</T>}
        </Card>
        <Card><StopRail tone={toneOf('to_pickup')} stops={b.stops.map((s): RailStop => ({ id: String(s.seq), seq: s.seq, kind: s.kind, name: s.name, status: 'pending' }))} render={(s) => <T size="small" color={c.inkSoft}>{b.stops.find((x) => x.seq === s.seq)!.address}</T>} /></Card>
        <Card><Facts>
          <Fact label={t('pickup')}>{app.f.when(b.pickupAt)}</Fact><Fact label={t('closes')}>{app.f.when(b.closesAt)}</Fact>
          {b.deliverBy && <Fact label={t('deliver_by')}>{app.f.when(b.deliverBy)}</Fact>}
          <Fact label={t('vehicles')}>{`${b.vehicleCount} × ${vehicles(b.vehicleType)}`}</Fact><Fact label={t('weight_each')}>{app.f.kg(b.weightKg)}</Fact>
          <Fact label={t('goods')}>{b.goodsDescription}</Fact>{b.notes && <Fact label={t('notes')}>{b.notes}</Fact>}
        </Facts></Card>
      </>}
      <Drawer open={asking} onClose={() => setAsking(false)} title={t('accept_title')}>
        <T>{t('accept_text')}</T><T size="page" weight="medium">{money}</T>
        {accept.error && <Note kind="bad">{accept.error}</Note>}
        <Button look="main" busy={accept.busy} onPress={() => { void accept.go(); }}>{t('accept')}</Button>
      </Drawer>
    </Screen>);
}
