import { theme } from '@freight/brand';
import { type ComponentRef, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { words } from '@/lib/app';
import { both } from '@/lib/i18n';
import { savePicture } from './save-picture';
import { Button, c, T } from './index';

const t = words(both({ en: { here: 'Sign here with the finger', again: 'Sign again' }, ar: { here: 'وقع هنا بإصبعك', again: 'وقع مرة أخرى' } }));
export type Strokes = [number, number][][];
export const strokePath = (s: Strokes) => s.map((l) => l.length === 1 ? `M${l[0]![0]} ${l[0]![1]}l.1 0` : `M${l.map((p) => p.join(' ')).join('L')}`).join('');
/** The receiver signs with the finger. `onDone` gets a function that makes the picture, called when the driver finishes the stop. */
export function Signature({ onChange, onActive }: { onChange: (make: (() => Promise<string>) | null) => void; onActive: (drawing: boolean) => void }) {
  const [strokes, setStrokes] = useState<Strokes>([]), box = useRef<ComponentRef<typeof View>>(null), size = useRef({ w: 1, h: 1 }), now = useRef<Strokes>([]);
  const tell = (s: Strokes) => { now.current = s; setStrokes(s); onChange(s.reduce((n, l) => n + l.length, 0) > 8 ? () => savePicture(box, s, size.current) : null); };
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { onActive(true); tell([...now.current, [[Math.round(e.nativeEvent.locationX), Math.round(e.nativeEvent.locationY)]]]); },
    onPanResponderMove: (e) => { const s = now.current, last = s.at(-1); if (last) tell([...s.slice(0, -1), [...last, [Math.round(e.nativeEvent.locationX), Math.round(e.nativeEvent.locationY)]]]); },
    onPanResponderRelease: () => onActive(false), onPanResponderTerminate: () => onActive(false),
  }));
  return (
    <View style={{ gap: 10 }}>
      <View ref={box} collapsable={false} accessibilityLabel={t('here')} testID="signature" onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }} {...pan.panHandlers} style={{ height: 190, borderRadius: theme.radius.control, backgroundColor: c.groundSoft, overflow: 'hidden', touchAction: 'none' } as object}>
        <View pointerEvents="none" style={{ flex: 1 }}><Svg style={{ flex: 1 }}><Path d={strokePath(strokes)} stroke={c.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg></View>
        {!strokes.length && <View pointerEvents="none" style={{ position: 'absolute', start: 0, end: 0, bottom: 18 }}><T center color={c.inkFaint}>{t('here')}</T></View>}
      </View>
      {!!strokes.length && <Button small look="plain" onPress={() => tell([])}>{t('again')}</Button>}
    </View>);
}
