import { icons, mirrored, theme, type EventName, type IconName } from '@freight/brand';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { app, words } from '@/lib/app';
import { both } from '@/lib/i18n';

/* The design rule of docs/DESIGN.md for the phone. The same values as the web app: packages/brand/src/theme.ts. */
export const c = theme.color;
const t = words(both({ en: { close: 'Close', back: 'Back' }, ar: { close: 'إغلاق', back: 'رجوع' } }));
/** A phone needs one font family for each weight. */
export const family = { light: 'Alexandria-Light', regular: 'Alexandria-Regular', medium: 'Alexandria-Medium', bold: 'Alexandria-SemiBold' } as const;
/** Phones turn left and right around in Arabic by themselves, a browser does not. */
const START = Platform.OS === 'web' && app.rtl ? 'right' : 'left', END = Platform.OS === 'web' && app.rtl ? 'left' : 'right';
type Size = keyof typeof theme.font.size;
type TextProps = { size?: Size; weight?: keyof typeof family; color?: string; center?: boolean; end?: boolean; lines?: number; ltr?: boolean; style?: StyleProp<TextStyle>; children?: ReactNode };
const HIGH: Record<Size, number> = { tiny: 1.45, small: 1.5, body: 1.5, strong: 1.5, lead: 1.45, title: 1.4, heading: 1.35, page: 1.3, hero: 1.15 };
export function T({ size = 'strong', weight = 'regular', color = c.ink, center, end, lines, ltr, style, children }: TextProps) {
  const px = theme.font.size[size], tight = app.rtl ? 0 : size === 'hero' ? theme.font.tight.hero : size === 'page' ? theme.font.tight.page : size === 'title' || size === 'heading' ? theme.font.tight.title : 0;
  return <Text numberOfLines={lines} maxFontSizeMultiplier={1.4} style={[{ fontSize: px, lineHeight: px * HIGH[size], letterSpacing: px * tight, fontFamily: family[weight], color, textAlign: center ? 'center' : end ? END : START, ...(ltr && { writingDirection: 'ltr' as const }), fontVariant: ['tabular-nums'] }, style]}>{children}</Text>; // design-ok: values from the theme
}
export function Icon({ name, size = 24, color = c.ink }: { name: IconName; size?: number; color?: string }) {
  return <Svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" style={app.rtl && mirrored.has(name) ? { transform: [{ scaleX: -1 }] } : undefined}><Path d={icons[name]} /></Svg>;
}
const LOOK = { main: [c.accent, c.onAccent, c.accentPress], soft: [c.control, c.ink, c.controlPress], sheet: [c.sheet, c.ink, c.controlPress], ink: [c.ink, c.onInk, c.inkSoft], danger: [c.dangerSoft, c.danger, c.controlPress], plain: ['transparent', c.ink, c.control] } as const; // design-ok: no fill
/** 56 high, because the driver wears gloves and stands in the sun. One main button on a screen. */
export function Button({ children, look = 'soft', icon, busy, disabled, onPress, small, grow, label }: { children?: ReactNode; look?: keyof typeof LOOK; icon?: IconName; busy?: boolean; disabled?: boolean; onPress: () => void; small?: boolean; grow?: boolean; label?: string }) {
  const [back, front, press] = LOOK[look];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: pressed ? press : back, minHeight: small ? 48 : 56, paddingHorizontal: children ? (small ? 18 : 24) : 0, minWidth: small ? 48 : 56, opacity: disabled ? 0.45 : 1 }, grow && { flex: 1 }]}>
      {busy ? <ActivityIndicator color={front} /> : icon && <Icon name={icon} color={front} size={small ? 20 : 24} />}
      {children !== undefined && <T size={small ? 'body' : 'lead'} weight="medium" color={front} lines={2} center style={{ flexShrink: 1 }}>{children}</T>}
    </Pressable>);
}
export function Card({ children, style, pad = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: boolean }) { return <View style={[s.card, pad && { padding: 20 }, style]}>{children}</View>; }
/** Every screen: the title on top, content that scrolls, and the one next action at the bottom, always in reach of the thumb. */
export function Screen({ title, sub, onBack, end, children, action, scroll = true, refresh }: { title?: ReactNode; sub?: ReactNode; onBack?: () => void; end?: ReactNode; children: ReactNode; action?: ReactNode; scroll?: boolean; refresh?: ComponentProps<typeof ScrollView>['refreshControl'] }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.ground }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.phone}>
        {(title || onBack || end) && <View style={s.top}>{onBack && <Button small look="plain" icon="back" label={t('back')} onPress={onBack} />}<View style={{ flex: 1 }}>{typeof title === 'string' ? <T size="heading" weight="bold" lines={1}>{title}</T> : title}{typeof sub === 'string' ? <T size="small" color={c.inkSoft} lines={1}>{sub}</T> : sub}</View>{end}</View>}
        {scroll ? <ScrollView refreshControl={refresh} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12, paddingBottom: 24 }}>{children}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
        {action && <Bottom>{action}</Bottom>}
      </KeyboardAvoidingView>
    </SafeAreaView>);
}
function Bottom({ children }: { children: ReactNode }) { const { bottom } = useSafeAreaInsets(); return <View style={[s.bottom, { paddingBottom: Math.max(16, bottom + 6) }]}>{children}</View>; }
export function Input({ label, value, onChange, ltr, error, ...rest }: { label: string; value: string; onChange: (v: string) => void; ltr?: boolean; error?: string | null } & Omit<ComponentProps<typeof TextInput>, 'onChange' | 'value'>) {
  const [on, setOn] = useState(false);
  return (
    <View style={{ gap: 6 }}><T size="small" color={c.inkSoft}>{label}</T>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholderTextColor={c.inkFaint} onFocus={() => setOn(true)} onBlur={() => setOn(false)} {...rest} style={[s.input, rest.multiline && { minHeight: 92, paddingTop: 14, textAlignVertical: 'top' }, { borderColor: error ? c.danger : on ? c.accent : c.control, textAlign: START, ...(ltr && { writingDirection: 'ltr' as const }) }]} />
      {error && <T size="small" color={c.danger}>{error}</T>}
    </View>);
}
/** Comes up from the bottom, over the screen. */
export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
        <Pressable accessibilityLabel={t('close')} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.ink, opacity: 0.35 }]} />
        <View accessibilityViewIsModal style={[s.drawer, { paddingBottom: Math.max(20, bottom + 8) }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><T size="heading" weight="medium" style={{ flex: 1 }}>{title}</T><Button small icon="close" label={t('close')} onPress={onClose} /></View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingTop: 12 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>);
}
export function Row({ title, sub, icon, end, onPress, first, tone = c.inkSoft }: { title: ReactNode; sub?: ReactNode; icon?: IconName; end?: ReactNode; onPress?: () => void; first?: boolean; tone?: string }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [s.row, !first && { borderTopWidth: 1, borderColor: c.line }, pressed && { backgroundColor: c.groundSoft }]}>
      {icon && <Icon name={icon} color={tone} />}<View style={{ flex: 1, gap: 1 }}>{typeof title === 'string' ? <T weight="medium">{title}</T> : title}{typeof sub === 'string' ? <T size="small" color={c.inkSoft}>{sub}</T> : sub}</View>{end}{onPress && !end && <Icon name="next" size={18} color={c.inkFaint} />}
    </Pressable>);
}
const NOTE = { info: [c.accentSoft, c.ink, 'info'], good: [c.successSoft, c.success, 'check'], warn: [c.warningSoft, c.warning, 'warning'], bad: [c.dangerSoft, c.danger, 'warning'] } as const;
export function Note({ kind = 'info', children, action }: { kind?: keyof typeof NOTE; children: ReactNode; action?: ReactNode }) {
  const [back, front, icon] = NOTE[kind];
  return <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 16, borderRadius: theme.radius.card, backgroundColor: back }}><Icon name={icon} color={front} size={20} /><View style={{ flex: 1, minWidth: 160 }}><T size="body" color={front}>{children}</T></View>{action}</View>;
}
export const toneOf = (e: EventName) => theme.event[e];
export function EventLine({ type, text, big }: { type: EventName; text: string; big?: boolean }) { return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name={type} size={big ? 24 : 18} color={toneOf(type)} /><T size={big ? 'lead' : 'body'} weight="medium" color={toneOf(type)}>{text}</T></View>; }
export type RailStop = { id: string; seq: number; kind: 'pickup' | 'delivery'; name: string; status: string };
/** Square = pickup, circle = delivery, filled = done, crossed = failed. */
export function StopRail({ stops, current, tone, render }: { stops: RailStop[]; current?: string | null; tone: string; render?: (s: RailStop) => ReactNode }) {
  return <View>{stops.map((x, n) => {
    const done = x.status === 'completed', failed = x.status === 'failed', skipped = x.status === 'skipped', now = x.id === current, back = failed ? c.danger : done ? tone : c.sheet;
    return (
      <View key={x.id} style={{ flexDirection: 'row', gap: 14, paddingBottom: n < stops.length - 1 ? 18 : 0 }}>
        <View style={{ width: 32 }}>
          <View style={{ width: 32, height: 32, borderRadius: x.kind === 'pickup' ? theme.radius.small : 16, backgroundColor: back, borderWidth: 2, borderColor: failed ? c.danger : done || now ? tone : c.lineStrong, alignItems: 'center', justifyContent: 'center' }}>{done || failed ? <Icon name={failed ? 'close' : 'check'} size={16} color={c.onAccent} /> : <T size="small" weight="bold" color={now ? tone : c.inkSoft}>{x.seq}</T>}</View>
          {n < stops.length - 1 && <View style={{ flex: 1, width: 2, marginBottom: -18, alignSelf: 'center', backgroundColor: done || failed || skipped ? tone : c.lineStrong }} />}
        </View>
        <View style={{ flex: 1, paddingTop: 3 }}><T weight={now ? 'bold' : 'medium'} color={skipped ? c.inkFaint : c.ink} style={skipped && { textDecorationLine: 'line-through' }}>{x.name}</T>{render?.(x)}</View>
      </View>);
  })}</View>;
}
const s = StyleSheet.create({
  phone: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, paddingHorizontal: 16, paddingVertical: 8 },
  bottom: { paddingHorizontal: 16, paddingTop: 12, gap: 10, backgroundColor: c.ground },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: theme.radius.pill, paddingVertical: 8 },
  card: { backgroundColor: c.sheet, borderRadius: theme.radius.card, overflow: 'hidden', boxShadow: theme.shadow.sheet },
  input: { minHeight: 54, borderRadius: theme.radius.control, borderWidth: 2, backgroundColor: c.control, paddingHorizontal: 16, fontFamily: family.regular, fontSize: theme.font.size.lead, color: c.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 20, paddingVertical: 10 },
  drawer: { width: '100%', maxWidth: 640, maxHeight: '90%', backgroundColor: c.sheet, borderTopStartRadius: theme.radius.card, borderTopEndRadius: theme.radius.card, paddingHorizontal: 20, paddingTop: 16 },
});
