import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';
import { app, nameOf } from '@/lib/app';
import { goBack } from '@/lib/back';
import { findPack, isAt, isDone, metresBetween, type Pack, packsAt } from '@/lib/trip';
import { Button, c, Card, Drawer, Icon, Input, Note, Row, Screen, T } from '@/ui';
import { Photos, Scanner } from '@/ui/camera';
import { t, useTrip } from './trip';

type Said = { text: string; kind: 'good' | 'warn' | 'bad' };
const STATE = { pending: 'pending', loaded: 'loaded', not_loaded: 'not_loaded', delivered: 'delivered', damaged: 'damaged', refused: 'refused_pack', wrong_item: 'wrong_item', missing: 'missing', undelivered: 'undelivered' } as const;
/** "Did it scan, and how many are left?" The number is the biggest thing on the screen, and the phone also shakes. */
export function ScanScreen() {
  const { order, step, here, act } = useTrip(), { height } = useWindowDimensions(), [code, setCode] = useState(''), [said, setSaid] = useState<Said | null>(null), [picked, setPicked] = useState<Pack | null>(null), last = useRef({ code: '', at: 0 });
  const stop = step.do === 'none' ? null : step.stop, stage = stop?.kind ?? 'pickup';
  const [at] = useState(stop?.id); // the stop where this screen was opened
  const real = order?.stops.find((s) => s.id === at) ?? null, list = order && real ? packsAt(order, real) : [], left = list.filter((p) => !isDone(p, stage)).length;
  const gone = !real, complete = list.length > 0 && !left;
  useEffect(() => { if (!gone && !complete) return undefined; const x = setTimeout(() => goBack(), gone ? 0 : 900); return () => clearTimeout(x); }, [gone, complete]);
  if (!order || !real) return null;
  const tell = (text: string, kind: Said['kind']) => { setSaid({ text, kind }); void Haptics.notificationAsync(kind === 'good' ? Haptics.NotificationFeedbackType.Success : kind === 'warn' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error).catch(() => {}); };
  const near = () => { if (here && !isAt(here, real)) { tell(t('too_far', { d: app.f.distance(metresBetween(here, real)), stop: real.name }), 'bad'); return false; } return true; };
  const read = (raw: string, method: 'camera' | 'manual') => {
    const now = Date.now(); if (method === 'camera' && last.current.code === raw && now - last.current.at < 2500) return; last.current = { code: raw, at: now };
    const p = findPack(order, raw); if (!p) return tell(t('not_here'), 'bad');
    if ((stage === 'pickup' ? p.pickupStopId : p.deliveryStopId) !== real.id) return tell(t('other_stop', { stop: order.stops.find((s) => s.id === (stage === 'pickup' ? p.pickupStopId : p.deliveryStopId))!.name }), 'bad');
    if (isDone(p, stage)) return tell(t('twice'), 'warn');
    if (!near()) return;
    act({ do: 'scan', orderId: order.id, code: p.code, stage, method, place: placeOf(here, real) }); tell(t('scanned', { code: p.printedCode ?? p.code }), 'good');
  };
  return (
    <Screen title={real.name} sub={t(stage === 'pickup' ? 'load_here' : 'unload_here')} onBack={() => goBack()} scroll={false}>
      <FlatList data={[...list].sort((a, b) => Number(isDone(a, stage)) - Number(isDone(b, stage)))} keyExtractor={(p) => p.id} contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 0, paddingBottom: 32 }} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<View style={{ gap: 12, paddingBottom: 12 }}>
          <Scanner height={Math.min(300, height * 0.34)} onCode={(x) => read(x, 'camera')} />
          <Card><View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>{left ? <><T size="hero" weight="light">{left}</T><View style={{ flex: 1 }}><T size="lead" weight="medium">{t('left')}</T><T color={c.inkSoft}>{list.length - left} / {list.length}</T></View></> : <><Icon name="check" size={40} color={c.success} /><T size="lead" weight="medium" style={{ flex: 1 }}>{t('all_done')}</T></>}</View></Card>
          {said && <Note kind={said.kind}>{said.text}</Note>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}><View style={{ flex: 1 }}><Input label={t('type_code')} ltr autoCapitalize="characters" autoCorrect={false} value={code} onChange={setCode} onSubmitEditing={() => { read(code, 'manual'); setCode(''); }} /></View><Button look="ink" disabled={!code.trim()} onPress={() => { read(code, 'manual'); setCode(''); }}>{t('ok')}</Button></View>
          <T size="small" color={c.inkSoft}>{t('tap_hint')}</T></View>}
        renderItem={({ item: p, index }) => { const state = stage === 'pickup' ? p.pickupStatus : p.deliveryStatus, good = state === 'loaded' || state === 'delivered'; return (
          <View style={{ backgroundColor: c.sheet, borderTopStartRadius: index ? 0 : 24, borderTopEndRadius: index ? 0 : 24, borderBottomStartRadius: index === list.length - 1 ? 24 : 0, borderBottomEndRadius: index === list.length - 1 ? 24 : 0, overflow: 'hidden' }}>
            <Row first={!index} title={<T weight="medium" ltr>{p.printedCode ?? p.code}</T>} sub={nameOf(p)} onPress={() => setPicked(p)} end={<T size="body" weight="medium" color={state === 'pending' ? c.inkFaint : good ? c.success : c.danger}>{t(STATE[state])}</T>} /></View>); }} />
      {picked && <PackDrawer pack={picked} onClose={() => setPicked(null)} onSave={(x) => { if (near()) act({ do: 'scan', orderId: order.id, code: picked.code, stage, method: 'manual', place: placeOf(here, real), ...x }); setPicked(null); }} />}
    </Screen>);
}
/** Without a GPS position the place of the stop is sent: the driver is there, and the server still knows the time and the person. */
export const placeOf = (here: { lat: number; lng: number } | null, s: { lat: number; lng: number }) => here ? { lat: here.lat, lng: here.lng } : { lat: s.lat, lng: s.lng };

function PackDrawer({ pack, onClose, onSave }: { pack: Pack; onClose: () => void; onSave: (x: { reasonCode?: string; note?: string; photo?: { uri: string } }) => void }) {
  const { step, reasons } = useTrip(), stage = step.do === 'none' ? 'pickup' : step.stop.kind, [code, setCode] = useState<string | null>(null), [note, setNote] = useState(''), [photos, setPhotos] = useState<string[]>([]), r = reasons.find((x) => x.code === code);
  const missing = r?.requiresPhoto && !photos.length ? t('photo_needed') : r?.requiresNote && note.trim().length < 2 ? t('note_needed') : null;
  return (
    <Drawer open onClose={onClose} title={pack.printedCode ?? pack.code}>
      <T color={c.inkSoft}>{nameOf(pack)}</T>
      {!r && <><Button look="main" icon="check" onPress={() => onSave({})}>{t('no_label')}</Button><T weight="medium" style={{ paddingTop: 8 }}>{t('which')}</T>{reasons.filter((x) => x.stage === stage).map((x) => <Button key={x.code} onPress={() => setCode(x.code)}>{nameOf(x)}</Button>)}</>}
      {r && <><Row first title={nameOf(r)} icon="warning" tone={c.warning} end={<Button small onPress={() => setCode(null)}>{t('change')}</Button>} /><Photos value={photos} onChange={setPhotos} max={1} /><Input label={t('note')} value={note} onChange={setNote} multiline /><Button look="main" disabled={!!missing} onPress={() => onSave({ reasonCode: r.code, ...(note.trim() && { note: note.trim() }), ...(photos[0] && { photo: { uri: photos[0] } }) })}>{missing ?? t('save')}</Button></>}
    </Drawer>);
}
