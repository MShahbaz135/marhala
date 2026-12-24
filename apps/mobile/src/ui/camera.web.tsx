import { View } from 'react-native';
import { words } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button } from './index';
import { PhotoRow } from './photo-row';
/** A browser has no barcode camera here, so codes are typed. Used only while developing. */
const t = words(both({ en: { add: 'Take a photo', another: 'Another photo' }, ar: { add: 'التقط صورة', another: 'صورة أخرى' } }));
export function Scanner(_: { onCode: (code: string) => void; height: number }) { return null; }
export function Photos({ value, onChange, max = 6 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const pick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png'; i.onchange = () => { const f = i.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => onChange([...value, r.result as string]); r.readAsDataURL(f); }; i.click(); };
  return <View style={{ gap: 12 }}>{!!value.length && <PhotoRow value={value} onChange={onChange} />}{value.length < max && <Button icon="photo" onPress={pick}>{t(value.length ? 'another' : 'add')}</Button>}</View>;
}
