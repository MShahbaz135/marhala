import { icons, theme } from '@freight/brand';
import { COUNTRY, frame, MAP, project } from '@freight/map-data';
import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useCompetingGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { app, useLoad } from '@/lib/app';
import { Button, c, Card, EventLine, family, Screen, T, toneOf } from '@/ui';
import { Bar } from './bar';
import { ago, type Cam, heading, type Held, isOld, type Live, panned, pinched, settled, STILL, type Zoom, zoomBy } from './logic';
import { call, MenuButton, Problem } from './parts';
import { events, t } from './words';

const whole = (w: number, h: number): Cam => frame(COUNTRY, w, h, { l: 8, r: 8, t: 8, b: 8 });

export function MapScreen() {
  const live = useLoad('/tracking/live', undefined, 10_000), [picked, pick] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { void live.reload(); }, [live.reload]));
  const trucks = live.data?.items ?? [], truck = trucks.find((x) => x.orderId === picked);
  return (
    <Screen title={t('map')} end={<MenuButton />} scroll={false} action={<Bar at="/map" />}>
      <GestureHandlerRootView style={{ flex: 1, overflow: 'hidden', backgroundColor: c.mapSea }}>
        <Picture trucks={trucks} picked={picked} onPick={pick}>
          {live.error && <View style={{ position: 'absolute', top: 12, start: 12, end: 72 }}><Problem error={live.error} retry={live.reload} /></View>}
          {truck && <View style={{ position: 'absolute', bottom: 12, start: 12, end: 12 }}><TruckCard truck={truck} onClose={() => pick(null)} /></View>}
        </Picture>
      </GestureHandlerRootView>
    </Screen>);
}

function Picture({ trucks, picked, onPick, children }: { trucks: Live[]; picked: string | null; onPick: (id: string | null) => void; children: React.ReactNode }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null), [cam, setCam] = useState<Cam | null>(null);
  const tx = useSharedValue(0), ty = useSharedValue(0), scale = useSharedValue(1), held = useRef<Held>(STILL), busy = useRef(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }] }));
  // The new drawing is there: take the finger movement off the old one.
  useLayoutEffect(() => { tx.value = 0; ty.value = 0; scale.value = 1; }, [cam, tx, ty, scale]);

  const w = size?.w ?? 0, h = size?.h ?? 0, zoom: Zoom = { min: size ? whole(w, h).z * 0.8 : 0.2, max: 12 };
  const hold = (next: Held) => { held.current = next; tx.value = next.tx; ty.value = next.ty; scale.value = next.s; };
  const start = () => { busy.current += 1; };
  const end = () => { busy.current -= 1; if (busy.current > 0 || !cam) return; const next = settled(cam, held.current, COUNTRY); held.current = STILL; setCam(next); };
  const pan = usePanGesture({ runOnJS: true, onActivate: start, onUpdate: (e) => hold(panned(held.current, e.changeX, e.changeY)), onDeactivate: end });
  const pinch = usePinchGesture({ runOnJS: true, onActivate: start, onUpdate: (e) => { if (cam) hold(pinched(held.current, e.scaleChange, e.focalX - w / 2, e.focalY - h / 2, cam, zoom)); }, onDeactivate: end });
  const tap = useTapGesture({ runOnJS: true, onDeactivate: (e) => {
    if (!cam) return;
    // The nearest truck within a finger's width.
    let best: string | null = null, near = theme.touch * 0.7, low = 0;
    for (const x of trucks) { if (!x.position) continue; const [px, py] = project(x.position.lat, x.position.lng), d = Math.hypot(w / 2 + (px - cam.x) * cam.z - e.x, h / 2 + (py - cam.y) * cam.z - e.y); if (d < near) { near = d; best = x.orderId; low = h / 2 + (py - cam.y) * cam.z > h * 0.4 ? py : 0; } }
    onPick(best);
    // The card covers the lower half: a truck there is moved up into view.
    if (low) setCam({ ...cam, y: low + (h * 0.25) / cam.z });
  } });
  const gesture = useCompetingGestures(tap, useSimultaneousGestures(pan, pinch));
  const step = (k: number) => cam && setCam(zoomBy(cam, k, zoom));

  return (
    <View style={{ flex: 1 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setSize({ w: width, h: height }); setCam((old) => old ?? whole(width, height)); }}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} accessible accessibilityRole="image" accessibilityLabel={t('map_label')}>
          {/* Drawn twice as wide and high as the view, so that dragging does not show an empty edge. */}
          {cam && <Animated.View style={[{ position: 'absolute', top: -h / 2, bottom: -h / 2, start: -w / 2, end: -w / 2 }, style]}><Drawing cam={cam} w={w} h={h} trucks={trucks} picked={picked} /></Animated.View>}
        </View>
      </GestureDetector>
      <View style={{ position: 'absolute', top: 12, end: 12, gap: 8 }}>
        <Button small look="sheet" icon="plus" label={t('zoom_in')} onPress={() => step(1.8)} />
        <Button small look="sheet" icon="minus" label={t('zoom_out')} onPress={() => step(1 / 1.8)} />
        <Button small look="sheet" icon="map" label={t('whole')} onPress={() => size && setCam(whole(w, h))} />
      </View>
      {children}
    </View>);
}

const Land = memo(function Land({ z }: { z: number }) {
  return <>
    <Path d={MAP.others} fill={c.mapOther} stroke={c.mapBorder} strokeWidth={1 / z} />
    <Path d={MAP.far} fill={c.mapOther} />
    <Path d={MAP.land} fill={c.mapLand} stroke={c.mapBorder} strokeWidth={1.5 / z} />
    <Path d={MAP.roads} fill="none" stroke={c.mapRoad} strokeWidth={2 / z} strokeLinecap="round" />
  </>;
});
function Drawing({ cam, w, h, trucks, picked }: { cam: Cam; w: number; h: number; trucks: Live[]; picked: string | null }) {
  const { x, y, z } = cam, chosen = trucks.find((v) => v.orderId === picked);
  // Stops and trucks keep their size on the screen at every zoom: everything is divided by z.
  return (
    <Svg width={w * 2} height={h * 2} viewBox={`${x - w / z} ${y - h / z} ${(2 * w) / z} ${(2 * h) / z}`}>
      <Land z={z} />
      {chosen?.stops.map((s) => {
        const [px, py] = project(s.lat, s.lng), r = 11 / z, done = s.status === 'completed', fill = done ? toneOf(chosen.event.type) : c.sheet;
        return <G key={s.id}>
          {s.kind === 'pickup' ? <Rect x={px - r} y={py - r} width={2 * r} height={2 * r} rx={3 / z} fill={fill} stroke={toneOf(chosen.event.type)} strokeWidth={2 / z} /> : <Circle cx={px} cy={py} r={r} fill={fill} stroke={toneOf(chosen.event.type)} strokeWidth={2 / z} />}
          <SvgText x={px} y={py + 4 / z} textAnchor="middle" fontSize={theme.font.size.tiny / z} fontFamily={family.bold} fill={done ? c.onAccent : c.ink}>{s.seq}</SvgText>
        </G>;
      })}
      {[...trucks].sort((a) => a.orderId === picked ? 1 : -1).map((v) => {
        if (!v.position) return null;
        const [px, py] = project(v.position.lat, v.position.lng), tone = toneOf(v.event.type), on = v.orderId === picked, old = isOld(v.position.recordedAt), size = (on ? 22 : 18) / z;
        return <G key={v.orderId}>
          <Circle cx={px} cy={py} r={size} fill={on ? tone : c.sheet} stroke={on ? c.sheet : tone} strokeWidth={3 / z} />
          {old && <Circle cx={px} cy={py} r={size + 4 / z} fill="none" stroke={tone} strokeWidth={2 / z} strokeDasharray={`${5 / z} ${4 / z}`} />}
          <G transform={`translate(${px - 10 / z} ${py - 10 / z}) scale(${20 / 24 / z})`}><Path d={icons[v.event.type]} fill="none" stroke={on ? c.onAccent : tone} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></G>
        </G>;
      })}
    </Svg>);
}

function TruckCard({ truck: x, onClose }: { truck: Live; onClose: () => void }) {
  const { stop, eta } = heading(x), seen = x.position && ago(x.position.recordedAt);
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T weight="bold" ltr style={{ flex: 1 }}>{x.number}</T><Button small icon="close" label={t('close')} onPress={onClose} /></View>
      <EventLine big type={x.event.type} text={events(x.event.type)} />
      {stop && <T weight="medium">{stop.name}</T>}
      <T size="small" color={c.inkSoft}>{[eta && t('arrives', { t: app.f.when(eta) }), seen ? t(seen.key, { n: seen.n }) : t('no_point')].filter(Boolean).join(' · ')}</T>
      <View style={{ gap: 8 }}>
        <Button icon="phone" onPress={() => call(x.driverPhone)}>{t('call', { name: x.driverName })}</Button>
        <Button look="main" onPress={() => router.push(`/orders/${x.orderId}`)}>{t('open_order')}</Button>
      </View>
    </Card>);
}
