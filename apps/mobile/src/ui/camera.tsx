import { theme } from '@freight/brand';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { words } from '@/lib/app';
import { keepPhoto } from '@/lib/files';
import { both } from '@/lib/i18n';
import { Button, c, T } from './index';
import { PhotoRow } from './photo-row';

const t = words(both({
  en: { why: 'The camera scans the packages.', allow: 'Allow the camera', settings: 'Open the settings of the phone', take: 'Take the photo', add: 'Take a photo', another: 'Another photo', light: 'Light', close: 'Close' },
  ar: { why: 'تمسح الكاميرا الطرود.', allow: 'اسمح بالكاميرا', settings: 'افتح إعدادات الجوال', take: 'التقط الصورة', add: 'التقط صورة', another: 'صورة أخرى', light: 'الإضاءة', close: 'إغلاق' },
}));
/** The camera that reads barcodes. It keeps running, so a driver can scan one package after the other. */
export function Scanner({ onCode, height }: { onCode: (code: string) => void; height: number }) {
  const [permission, ask] = useCameraPermissions(), [light, setLight] = useState(false);
  useEffect(() => { if (permission && !permission.granted && permission.canAskAgain) void ask(); }, [permission, ask]);
  if (!permission?.granted) return <View style={{ height: 150, alignItems: 'center', justifyContent: 'center', gap: 12 }}><T center>{t('why')}</T>{permission && <Button small look="ink" onPress={() => { if (permission.canAskAgain) void ask(); else void Linking.openSettings(); }}>{t(permission.canAskAgain ? 'allow' : 'settings')}</Button>}</View>;
  return (
    <View style={{ height, overflow: 'hidden', borderRadius: theme.radius.card, backgroundColor: c.ink }}>
      <CameraView style={{ flex: 1 }} facing="back" enableTorch={light} barcodeScannerSettings={{ barcodeTypes: ['code128', 'qr'] }} onBarcodeScanned={(r) => onCode(r.data)} />
      <View pointerEvents="none" style={{ position: 'absolute', start: 28, end: 28, top: '30%', height: '40%', borderRadius: theme.radius.control, borderWidth: 3, borderColor: c.onAccent, opacity: 0.9 }} />
      <View style={{ position: 'absolute', end: 12, bottom: 12 }}><Button small look={light ? 'main' : 'sheet'} onPress={() => setLight(!light)}>{t('light')}</Button></View>
    </View>);
}
/** A row of photos with a button to take the next one. */
export function Photos({ value, onChange, max = 6 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), camera = useRef<CameraView>(null), [permission, ask] = useCameraPermissions(), { top, bottom } = useSafeAreaInsets();
  const start = async () => { if (permission?.granted || (await ask()).granted) setOpen(true); else void Linking.openSettings(); };
  const take = async () => { setBusy(true); try { const p = await camera.current?.takePictureAsync({ quality: 0.8, skipProcessing: false }); if (p) { onChange([...value, await keepPhoto(p.uri)]); setOpen(false); } } finally { setBusy(false); } };
  return (
    <View style={{ gap: 12 }}>
      {!!value.length && <PhotoRow value={value} onChange={onChange} />}
      {value.length < max && <Button icon="photo" onPress={start}>{t(value.length ? 'another' : 'add')}</Button>}
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: c.ink }}><CameraView ref={camera} style={{ flex: 1 }} facing="back" />
          <View style={{ position: 'absolute', end: 16, top: top + 12 }}><Button small look="sheet" icon="close" label={t('close')} onPress={() => setOpen(false)} /></View>
          <View style={{ position: 'absolute', start: 24, end: 24, bottom: bottom + 24 }}><Button look="main" icon="photo" busy={busy} onPress={take}>{t('take')}</Button></View></View>
      </Modal>
    </View>);
}
