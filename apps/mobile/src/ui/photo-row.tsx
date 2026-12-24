import { theme } from '@freight/brand';
import { Image, View } from 'react-native';
import { app, words } from '@/lib/app';
import { both } from '@/lib/i18n';
import { Button } from './index';
const t = words(both({ en: { remove: 'Remove photo {n}' }, ar: { remove: 'احذف الصورة {n}' } }));
export function PhotoRow({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{value.map((uri, n) => <View key={uri}><Image source={{ uri }} style={{ width: 96, height: 96, borderRadius: theme.radius.control }} /><View style={{ position: 'absolute', end: -6, top: -6, transform: [{ scale: 0.75 }] }}><Button small look="ink" icon="close" label={t('remove', { n: app.f.number(n + 1) })} onPress={() => onChange(value.filter((x) => x !== uri))} /></View></View>)}</View>;
}
