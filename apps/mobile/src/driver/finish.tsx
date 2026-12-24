import { router } from 'expo-router';
import { useState } from 'react';
import { app, nameOf, useAction } from '@/lib/app';
import { goBack } from '@/lib/back';
import { Button, c, Card, Input, Note, Row, Screen, T } from '@/ui';
import { Photos } from '@/ui/camera';
import { Signature } from '@/ui/signature';
import { placeOf } from './scan';
import { t, useTrip } from './trip';

export function FinishScreen() {
  const { order, step, here, act, say } = useTrip(), [photos, setPhotos] = useState<string[]>([]), [name, setName] = useState(step.do === 'none' ? '' : step.stop.receiverName ?? ''), [sign, setSign] = useState<{ make: () => Promise<string> } | null>(null), [drawing, setDrawing] = useState(false);
  const save = useAction(async () => {
    if (!order || step.do === 'none') return; const { stop } = step, delivery = stop.kind === 'delivery';
    act({ do: 'complete', orderId: order.id, stopId: stop.id, place: placeOf(here, stop), photos: photos.map((uri) => ({ uri })), ...(delivery && { signature: { uri: await sign!.make() }, receivedBy: name.trim() }) });
    say(t(delivery ? 'done_delivery' : 'done_pickup')); router.dismissTo('/');
  });
  if (!order || step.do === 'none') return null;
  const delivery = step.stop.kind === 'delivery', missing = [!photos.length && t('need_photo'), delivery && name.trim().length < 2 && t('need_name'), delivery && !sign && t('need_sign')].filter((x): x is string => !!x), ready = !missing.length;
  return (
    <Screen title={t(delivery ? 'finish_delivery' : 'finish_pickup')} sub={step.stop.name} onBack={() => goBack()} scroll action={<>{!ready && <T size="small" color={c.inkSoft} center>{t('still_need', { what: missing.join(app.rtl ? '، ' : ', ') })}</T>}<Button look="main" icon="check" busy={save.busy} disabled={!ready || drawing} onPress={() => { void save.go(); }}>{t(delivery ? 'finish_delivery' : 'finish_pickup')}</Button></>}>
      {save.error && <Note kind="bad">{save.error}</Note>}
      <Card style={{ gap: 14 }}><T size="title" weight="medium">{t(delivery ? 'photo_delivery' : 'photo_title')}</T><Photos value={photos} onChange={setPhotos} /></Card>
      {delivery && <><Card style={{ gap: 14 }}><T size="title" weight="medium">{t('who')}</T><Input label={t('name')} value={name} onChange={setName} autoComplete="off" /></Card><Card style={{ gap: 14 }}><T size="title" weight="medium">{t('signature')}</T><Signature onChange={(make) => setSign(make && { make })} onActive={setDrawing} /></Card></>}
    </Screen>);
}
export function FailScreen() {
  const { order, step, here, act, reasons, maxAttempts: max, say } = useTrip(), [code, setCode] = useState<string | null>(null), [note, setNote] = useState(''), [photos, setPhotos] = useState<string[]>([]);
  if (!order || step.do === 'none') return null;
  const { stop } = step, r = reasons.find((x) => x.code === code), n = stop.failedAttempts + 1, last = order.kind === 'delivery' && n >= max, missing = !r ? t('fail_title') : r.requiresPhoto && !photos.length ? t('photo_needed') : r.requiresNote && note.trim().length < 2 ? t('note_needed') : null;
  const save = () => { act({ do: 'fail', orderId: order.id, stopId: stop.id, place: placeOf(here, stop), reasonCode: r!.code, ...(note.trim() && { note: note.trim() }), ...(photos[0] && { photo: { uri: photos[0] } }) }); say(t('failed_saved')); router.dismissTo('/'); };
  return (
    <Screen title={t('fail_title')} sub={stop.name} onBack={() => goBack()} action={<Button look="main" disabled={!!missing} onPress={save}>{missing ?? t('fail_send')}</Button>}>
      <Note kind={last || r?.isFinal ? 'warn' : 'info'}>{r?.isFinal && order.kind === 'delivery' ? t('fail_final') : last ? t('fail_last') : t('fail_try', { n: app.f.number(n), max })}</Note>
      <Card pad={false}>{reasons.filter((x) => x.stage === 'stop').map((x, i) => <Row key={x.code} first={!i} title={nameOf(x)} icon={x.code === code ? 'check' : undefined} tone={c.accent} onPress={() => setCode(x.code)} />)}</Card>
      {r && <Card style={{ gap: 14 }}><Photos value={photos} onChange={setPhotos} max={1} /><Input label={t('note')} value={note} onChange={setNote} multiline /></Card>}
    </Screen>);
}
