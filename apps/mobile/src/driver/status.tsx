import { theme } from '@freight/brand';
import { Linking, View } from 'react-native';
import { outbox, useOutbox, useSession } from '@/lib/app';
import { Button, c, Note, T } from '@/ui';
import { t, useTrip } from './trip';

/** Only what the driver must know: no connection, work that waits, a problem with the GPS, or something the server refused. */
export function Status() {
  const { online } = useSession(), box = useOutbox(), { gps, order } = useTrip(), n = box.waiting.length;
  return (
    <>
      {box.refused.map((r) => <Note key={r.job.key} kind="bad" action={<Button small look="sheet" onPress={() => outbox.forget(r.job.key)}>{t('understood')}</Button>}>{t('refused')} {r.job.do === 'scan' ? `${r.job.code}. ` : ''}{r.message}</Note>)}
      {!online ? <Note kind="warn">{t('offline')}{n ? ` ${t('waiting_n', { n })}.` : ''}</Note> : n > 0 && <Note>{t('waiting_n', { n })}</Note>}
      {order && gps !== 'on' && <Note kind="warn" action={<Button small look="sheet" onPress={() => { void Linking.openSettings(); }}>{t('open_settings')}</Button>}>{t(gps === 'refused' ? 'gps_refused' : gps === 'off' ? 'gps_off' : 'gps_open')}</Note>}
    </>);
}
export function Toast() { const { toast } = useTrip(); return toast ? <View accessibilityLiveRegion="assertive" style={{ alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 12, borderRadius: theme.radius.pill, backgroundColor: c.ink }}><T color={c.onInk} weight="medium">{toast}</T></View> : null; }
