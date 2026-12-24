import { theme, type IconName } from '@freight/brand';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { c, Icon, T } from '@/ui';
import { t } from './words';

const PLACES = [['/', 'home', 'today'], ['/browse', 'search', 'find_tab'], ['/orders', 'order', 'orders'], ['/map', 'map', 'map']] as const satisfies readonly (readonly [string, IconName, string])[];
export type Place = (typeof PLACES)[number][0];
/** The four places of a dispatcher. The one you are in is the ink pill. */
export function Bar({ at }: { at: Place }) {
  return (
    <View accessibilityRole="tablist" style={s.bar}>{PLACES.map(([path, icon, word]) => {
      const on = path === at, color = on ? c.onInk : c.ink;
      return (
        <Pressable key={path} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => { if (!on) router.replace(path); }} style={[s.item, on && { backgroundColor: c.ink }]}>
          <Icon name={icon} size={20} color={color} /><T size="tiny" weight="medium" color={color} center lines={1}>{t(word)}</T>
        </Pressable>);
    })}</View>);
}
const s = StyleSheet.create({
  bar: { flexDirection: 'row', gap: theme.gap, padding: theme.gap, borderRadius: theme.radius.pill, backgroundColor: c.sheet, boxShadow: theme.shadow.sheet },
  item: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: theme.radius.pill },
});
