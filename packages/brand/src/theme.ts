/**
 * THE DESIGN RULE. The only place with colours, fonts, sizes, corners, shadows and motion, for web, mobile and printed papers.
 * The owner approved this design ("Open sky") on 23 December 2026. Read docs/DESIGN.md before any screen.
 * Names say what a value means, never what it looks like. A new brand look changes this file and nothing else.
 */
export const theme = {
  color: {
    /** The brand colour: the main button, the active route, focus. White text on it. */
    accent: '#0a5cff', accentPress: '#0848cc', accentSoft: '#e3ecff', onAccent: '#ffffff',
    ink: '#0b1a30', inkSoft: '#44536b', inkFaint: '#51607a', onInk: '#ffffff',
    /** The page behind everything, and the sheets and controls on it. */
    ground: '#cddded', groundSoft: '#eef3f9', sheet: '#ffffff', control: '#e8eff7', controlPress: '#dbe5f1', line: '#d5dfea', lineStrong: '#a3b2c6',
    danger: '#b3261e', dangerSoft: '#fdeceb', warning: '#9a5200', warningSoft: '#fdf1e0', success: '#1f6b34', successSoft: '#e6f4ea',
    mapSea: '#cddded', mapLand: '#fbfcfe', mapOther: '#e2e9f1', mapBorder: '#cfdae6', mapRoad: '#d9e2ec', routeNext: '#a9c5ff', routeLater: '#7f93b0',
  },
  /** What a truck is doing now. Never a status such as late, on time or no signal. */
  event: { waiting: '#51607a', to_pickup: '#44536b', loading: '#9a5200', in_transit: '#0a5cff', arriving: '#7a2fd0', unloading: '#00736a', finished: '#1f6b34', cancelled: '#b3261e' },
  /** The drawn landscape behind the sign-in pages: road, desert, city, truck. Only for that picture, never for text or controls. */
  scene: {
    sun: '#fff3d6', cloud: '#e6eff8', hillFar: '#bacee3', hillNear: '#a5bdd7', city: '#94afcd', cityLight: '#c4d6e8',
    sandFar: '#efe3cf', sand: '#e5d3b5', sandShade: '#d6bf9a', road: '#55657d', roadEdge: '#46556c', roadLine: '#f4f7fb',
    leaf: '#4b8468', trunk: '#8d755a', wall: '#f7fafd', wallShade: '#d9e4ef', door: '#8fa6c0', window: '#17304f', windowLight: '#5d7da3', tyre: '#1c2838', rim: '#c3cfdc', lamp: '#ffd27a',
  },
  font: {
    /** One family for both scripts, so English and Arabic look like one product. */
    family: 'Alexandria', fallback: "'Segoe UI', Tahoma, sans-serif", lineHeight: 1.5,
    weight: { light: 300, regular: 400, medium: 500, bold: 600 },
    /** Pixels on the web and in the mobile app. No other size is allowed. */
    size: { tiny: 12, small: 13, body: 14, strong: 15, lead: 17, title: 19, heading: 21, page: 28, hero: 54 },
    tight: { title: -0.02, page: -0.025, hero: -0.05 }, // letter spacing in em, Latin only: Arabic letters must stay joined
  },
  radius: { small: 10, control: 14, card: 24, pill: 999 },
  /** Smallest thing a finger can press. Controls are 44 or 48 high. */
  touch: 44, controlHigh: 48, gap: 4,
  glass: { fill: 'rgba(255,255,255,.84)', fillOpen: 'rgba(255,255,255,.97)', blur: 'blur(22px) saturate(1.5)' },
  shadow: { glass: '0 1px 1px rgba(20,44,84,.05),0 18px 40px -18px rgba(20,44,84,.35)', sheet: '0 1px 2px rgba(20,44,84,.06),0 10px 28px -18px rgba(20,44,84,.28)' },
  motion: { ease: 'cubic-bezier(.22,1,.36,1)', fast: 200, normal: 350, slow: 550 },
} as const;
export type Theme = typeof theme;
export type EventName = keyof Theme['event'];

const kebab = (s: string) => s.replace(/[A-Z_]/g, (c) => `-${c.replace('_', '').toLowerCase()}`);
/** The same values as CSS variables for the web app. */
export function themeCss(t: Theme = theme): string {
  const v = (prefix: string, o: Record<string, string | number>, unit = '') => Object.entries(o).map(([k, x]) => `--${prefix}-${kebab(k)}:${x}${unit}`);
  return `:root{${[
    ...v('c', t.color), ...v('ev', t.event), ...v('sc', t.scene), ...v('fs', t.font.size, 'px'), ...v('r', t.radius, 'px'), ...v('sh', t.shadow),
    `--glass:${t.glass.fill}`, `--glass-open:${t.glass.fillOpen}`, `--glass-blur:${t.glass.blur}`,
    `--ease:${t.motion.ease}`, `--fast:${t.motion.fast}ms`, `--normal:${t.motion.normal}ms`, `--slow:${t.motion.slow}ms`,
  ].join(';')}}`;
}
