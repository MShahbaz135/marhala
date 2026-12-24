'use client';
import { useApp } from '@/lib/app';

/** Everything is a colour of the brand, so a new brand repaints the picture. */
const c = (name: string) => `var(--c-${name})`;
type XY = [number, number];
type Vehicle = 'truck' | 'van';
/** One road is two curves, 1280 by 800 and far past every side for a very wide screen. `there` and `back` are the lanes: where each vehicle starts, in % of the road. `seconds` is one trip. */
type Road = { line: [XY, XY, XY, XY, XY, XY, XY]; seconds: number; there: [number, Vehicle?][]; back: [number, Vehicle?][] };
/** A later road is a bridge over the earlier ones. */
const ROADS: Road[] = [
  { line: [[-500, 720], [-60, 720], [380, 650], [620, 480], [860, 310], [1040, 230], [1900, 330]], seconds: 46, there: [[24], [39, 'van'], [53], [68], [84]], back: [[30], [46], [61, 'van'], [74]] },
  { line: [[1900, 610], [1480, 610], [1260, 520], [1060, 560], [860, 600], [740, 800], [690, 1300]], seconds: 42, there: [[22], [36], [50, 'van'], [66]], back: [[28, 'van'], [43], [58]] },
  { line: [[540, -400], [540, 0], [640, 170], [800, 330], [960, 490], [1060, 720], [1010, 1300]], seconds: 40, there: [[24], [38, 'van'], [52], [70]], back: [[31], [47], [62, 'van']] },
];
const LANE = 22, STEPS = 60;

/** Places at equal distances along a road, each with its direction. Moving from place to place with `transform` is work for the graphics card, so it stays smooth on a slow computer. */
function places({ line }: Road) {
  const fine: XY[] = [];
  for (const s of [0, 3]) for (let i = s ? 1 : 0; i <= 200; i++) {
    const t = i / 200, u = 1 - t, at = (k: 0 | 1) => u * u * u * line[s]![k] + 3 * u * u * t * line[s + 1]![k] + 3 * u * t * t * line[s + 2]![k] + t * t * t * line[s + 3]![k];
    fine.push([at(0), at(1)]);
  }
  const far = [0]; for (let i = 1; i < fine.length; i++) far.push(far[i - 1]! + Math.hypot(fine[i]![0] - fine[i - 1]![0], fine[i]![1] - fine[i - 1]![1]));
  let i = 1, turn = 0;
  return Array.from({ length: STEPS + 1 }, (_, n) => {
    const want = far.at(-1)! * n / STEPS; while (i < fine.length - 1 && far[i]! < want) i++;
    const a = fine[i - 1]!, b = fine[i]!, f = (want - far[i - 1]!) / (far[i]! - far[i - 1]!), raw = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    turn = n ? raw + 360 * Math.round((turn - raw) / 360) : raw; // never a jump from 180 to -180
    return `translate(${(a[0] + (b[0] - a[0]) * f).toFixed(1)}px,${(a[1] + (b[1] - a[1]) * f).toFixed(1)}px) rotate(${turn.toFixed(1)}deg)`;
  });
}
const PLACES = ROADS.map(places);
const MOVES = PLACES.map((all, n) => `@keyframes road-${n}{${all.map((at, i) => `${(i * 100 / STEPS).toFixed(2)}%{transform:${at}}`).join('')}}`).join('');
const draw = ({ line: [a, ...rest] }: Road) => `M${a.join(' ')}C${rest.map((p) => p.join(' ')).join(' ')}`;

/** A vehicle from above, its nose to the right and its middle on 0. */
const Shape = ({ kind }: { kind: Vehicle }) => kind === 'van' ? (
  <>
    <rect x="-24" y="-10" width="52" height="26" rx="7" fill={c('ink')} opacity=".22" />
    <rect x="-26" y="-12" width="52" height="24" rx="7" fill={c('on-accent')} /><rect x="9" y="-9" width="8" height="18" rx="3" fill={c('ink')} />
  </>) : (
  <>
    <rect x="-44" y="-10" width="92" height="26" rx="6" fill={c('ink')} opacity=".22" />
    <rect x="-46" y="-13" width="66" height="26" rx="3" fill={c('on-accent')} /><path d="M-34 -13V13M-18 -13V13M-2 -13V13" stroke={c('line')} strokeWidth="1.5" />
    <rect x="23" y="-12" width="23" height="24" rx="6" fill={c('ink')} /><rect x="36" y="-9" width="6" height="18" rx="2.5" fill={c('route-next')} />
  </>);

/** The roads behind the pages before sign-in. In Arabic the picture is mirrored, and the lanes change sides, so people still drive on the right. */
export function Roads() {
  const { locale } = useApp(), lane = locale === 'ar' ? -LANE : LANE;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-accent">
      <style>{MOVES}</style>
      <div className="absolute inset-0 max-tab:-start-20 max-tab:-end-25 max-tab:bottom-auto max-tab:h-100">
        <svg viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice" className="mirror block size-full overflow-visible">
          {ROADS.map((road, r) => (
            <g key={r}>
              <g fill="none"><path d={draw(road)} stroke={c('accent')} strokeWidth="100" /><path d={draw(road)} stroke={c('accent-press')} strokeWidth="88" /><path d={draw(road)} stroke={c('route-next')} strokeWidth="2.5" strokeDasharray="22 20" /></g>
              {[road.there, road.back].map((all, back) => all.map(([at, kind = 'truck']) => {
                const time = road.seconds * (back ? 1.15 : 1);
                return (
                  <g key={`${back} ${at}`} className="truck" style={{ transform: PLACES[r]![Math.round(at * STEPS / 100)], animation: `road-${r} ${time}s linear ${-time * (back ? 100 - at : at) / 100}s infinite ${back ? 'reverse' : 'normal'}` }}>
                    <g transform={`${back ? 'rotate(180) ' : ''}translate(0 ${lane})`}><Shape kind={kind} /></g>
                  </g>);
              }))}
            </g>))}
        </svg>
      </div>
    </div>);
}
