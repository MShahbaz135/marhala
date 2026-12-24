import { theme } from '@freight/brand';

/** A colour of the picture. They live in packages/brand, so a new brand repaints it. */
const c = (name: keyof typeof theme.scene) => `var(--sc-${name.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)})`;
const ACCENT = 'var(--c-accent)', PRESS = 'var(--c-accent-press)', WHITE = 'var(--c-on-accent)';

/** The mark of the logo. In Arabic the whole picture is mirrored, so the mark is turned back. */
const Mark = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <g transform={`translate(${x} ${y}) scale(${size / 34})`}><g className="mirror" style={{ transformBox: 'fill-box', transformOrigin: 'center' }}><circle cx="17" cy="17" r="17" fill={ACCENT} /><path d="M9 23C14 23 12 12 17 12S20 23 25 11" fill="none" stroke={WHITE} strokeWidth="3.4" strokeLinecap="round" /></g></g>);
const Wheel = ({ x, y, r }: { x: number; y: number; r: number }) => <g transform={`translate(${x} ${y})`}><circle r={r} fill={c('tyre')} /><circle r={r * 0.56} fill={c('rim')} /><circle r={r * 0.2} fill={c('tyre')} /></g>;
const Cloud = ({ x, y, s }: { x: number; y: number; s: number }) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M20 60a20 20 0 01-2-40 34 34 0 0162-10 26 26 0 0142 14 18 18 0 01-2 36z" fill={c('cloud')} />;
const Palm = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" strokeLinecap="round">
    <path d="M0 0C-3 -30 0 -60 5 -88" stroke={c('trunk')} strokeWidth="7" />
    <path d="M5 -88C-8 -104 -26 -102 -36 -84M5 -88C-10 -92 -24 -84 -27 -66M5 -88C0 -108 -12 -118 -26 -116M5 -88C18 -104 36 -102 46 -84M5 -88C20 -92 34 -84 37 -66M5 -88C10 -108 22 -118 36 -116" stroke={c('leaf')} strokeWidth="7" />
  </g>);

/** A lorry seen from the side, 480 by 150, its wheels on the lower edge. */
function Truck() {
  return (
    <svg viewBox="0 0 480 150" className="block h-auto w-full overflow-visible">
      <ellipse cx="240" cy="149" rx="236" ry="5" fill={c('roadEdge')} />
      <rect x="20" y="108" width="352" height="10" fill={c('window')} />
      <rect x="4" y="2" width="350" height="106" rx="6" fill={c('wall')} />
      <path d="M4 88H354V102a6 6 0 01-6 6H10a6 6 0 01-6-6z" fill={ACCENT} />
      <path d="M74 8V82M144 8V82M214 8V82M284 8V82" stroke={c('wallShade')} strokeWidth="2" />
      <Mark x={157} y={22} size={44} />
      <rect x="4" y="92" width="5" height="10" rx="2" fill={c('lamp')} />
      <path d="M150 118H262V130a4 4 0 01-4 4H154a4 4 0 01-4-4z" fill={c('door')} />
      {/* cab */}
      <path d="M368 22C384 8 404 4 424 4V24H368z" fill={PRESS} />
      <path d="M366 24H436C446 24 452 29 455 38L467 78C469 84 470 88 470 94V122a8 8 0 01-8 8H366z" fill={ACCENT} />
      <path d="M414 36H438C442 36 444 38 445 42L455 76H414z" fill={c('window')} /><path d="M424 36H433L425 76H414V74z" fill={c('windowLight')} />
      <path d="M378 34H404V122H378z" fill={PRESS} opacity=".45" />
      <path d="M414 88H424" stroke={WHITE} strokeWidth="4" strokeLinecap="round" />
      <path d="M452 46H464V68H456" fill="none" stroke={c('window')} strokeWidth="5" strokeLinejoin="round" />
      <rect x="456" y="98" width="14" height="10" rx="3" fill={c('lamp')} />
      <rect x="440" y="118" width="34" height="14" rx="4" fill={c('window')} />
      <Wheel x={48} y={130} r={19} /><Wheel x={92} y={130} r={19} /><Wheel x={136} y={130} r={19} /><Wheel x={326} y={130} r={19} /><Wheel x={424} y={130} r={19} />
    </svg>);
}
/** A small delivery van, 150 by 70. */
function Van() {
  return (
    <g>
      <ellipse cx="76" cy="70" rx="74" ry="3" fill={c('roadEdge')} />
      <path d="M8 4H96C106 4 112 8 117 16L128 34 142 39C147 41 149 44 149 49V56a4 4 0 01-4 4H6a4 4 0 01-4-4V10a6 6 0 016-6z" fill={c('wall')} />
      <path d="M2 44H147C149 46 149 48 149 50V56a4 4 0 01-4 4H6a4 4 0 01-4-4z" fill={ACCENT} />
      <path d="M92 13H99C104 13 107 15 110 20L118 34H92z" fill={c('window')} />
      <path d="M85 10V58" stroke={c('wallShade')} strokeWidth="2" /><Mark x={34} y={12} size={26} />
      <rect x="141" y="43" width="8" height="6" rx="2" fill={c('lamp')} />
      <Wheel x={32} y={58} r={12} /><Wheel x={118} y={58} r={12} />
    </g>);
}
/** The place where goods arrive, 250 wide, standing on y = 0. */
function Warehouse() {
  return (
    <g>
      <path d="M0 -112L125 -142 250 -112V0H0z" fill={c('wall')} /><path d="M-8 -108L125 -141 258 -108V-116L125 -149 -8 -116z" fill={ACCENT} />
      {[22, 98, 174].map((x) => <g key={x}><rect x={x} y="-62" width="54" height="62" fill={c('door')} /><path d={`M${x} -48h54M${x} -34h54M${x} -20h54`} stroke={c('wallShade')} strokeWidth="2" /><path d={`M${x - 6} -70h66l4 12h-74z`} fill={PRESS} /></g>)}
      <Mark x={110} y={-118} size={30} />
      <path d="M-34 0V-22H-12V0zM-30 -22V-40H-14V-22z" fill={c('sandShade')} /><path d="M-23 -22V-12M-22 -40V-32" stroke={c('trunk')} strokeWidth="3" />
      {/* the pin of the delivery */}
      <path d="M125 -166C108 -188 100 -198 100 -211A25 25 0 01150 -211C150 -198 142 -188 125 -166z" fill={ACCENT} /><circle cx="125" cy="-211" r="10" fill={WHITE} />
    </g>);
}

/**
 * The picture behind the sign-in pages: a lorry and a van on a desert road, a city far away and a warehouse at the end.
 * It is as high as half the window (10 units are 1% of the height) and the land goes on far past both sides, so it fits a phone and a very wide screen.
 */
export function Scene() {
  return (
    <div aria-hidden dir="ltr" className="mirror pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <svg viewBox="0 0 1600 500" className="absolute bottom-0 left-1/2 h-[50svh] w-[160svh] max-w-none -translate-x-1/2 overflow-visible">{/* design-ok: the picture is mirrored as a whole */}
        <circle cx="1450" cy="-190" r="62" fill={c('sun')} />
        <Cloud x={60} y={-330} s={1.1} /><Cloud x={1180} y={-395} s={0.8} /><Cloud x={620} y={-400} s={0.7} /><Cloud x={1560} y={-90} s={1} /><Cloud x={-330} y={-170} s={1.3} /><Cloud x={-20} y={40} s={0.7} />
        <path d="M-2400 500V250L-1900 210-1500 236-1100 190-760 232-420 196-300 200-240 236-60 250 60 212 250 204 300 240 520 262 760 258 930 214 1130 206 1180 238 1330 246 1450 190 1640 184 1700 226 1980 246 2300 196 2700 232 3200 200 4000 240V500z" fill={c('hillFar')} />
        <path d="M-2400 500V300L-1700 262-1200 296-700 258-330 292-120 262 40 258 90 290 380 306 700 300 1010 306 1130 268 1330 262 1390 292 1700 270 2100 300 2600 262 3200 296 4000 270V500z" fill={c('hillNear')} />
        <g fill={c('city')}>
          <path d="M470 340V262h34v78zM508 340V232h26v108zM538 340V276h38v64zM660 340V250h30v90zM694 340V282h40v58zM738 340V256h24v84zM766 340V290h44v50zM430 340V290h36v50zM814 340V300h30v40z" />
          <path fillRule="evenodd" d="M582 340C584 270 588 220 592 176H622C626 220 630 270 632 340zM598 184C598 200 602 212 607 212S616 200 616 184z" />
          <path d="M640 340L651 206 662 340z" /><circle cx="651" cy="232" r="6" />
        </g>
        <path d="M478 274h6v6h-6zM490 274h6v6h-6zM478 290h6v6h-6zM490 306h6v6h-6zM515 246h5v6h-5zM524 262h5v6h-5zM515 278h5v6h-5zM546 288h6v6h-6zM560 288h6v6h-6zM668 262h5v6h-5zM678 278h5v6h-5zM668 294h5v6h-5zM704 294h6v6h-6zM720 294h6v6h-6zM746 268h5v6h-5zM746 290h5v6h-5zM778 302h6v6h-6zM794 302h6v6h-6zM440 302h6v6h-6z" fill={c('cityLight')} />
        <path d="M-2400 500V330C-1900 300 -1500 350 -1000 326S-300 304 100 330 640 346 900 328 1400 306 1700 330 2500 350 4000 316V500z" fill={c('sandFar')} />
        <path d="M-2400 500V372C-1700 340 -1200 384 -600 362S160 344 420 368 1000 384 1300 364 2100 350 2600 372 3500 380 4000 360V500z" fill={c('sand')} />
        <Palm x={96} y={392} s={1.15} /><Palm x={150} y={396} s={0.85} /><Palm x={1290} y={394} s={1} /><Palm x={1640} y={396} s={1.2} /><Palm x={-260} y={392} s={1} /><Palm x={1880} y={392} s={0.9} />
        <g transform="translate(1350 400)"><Warehouse /></g>
        <rect x="-2400" y="398" width="6400" height="64" fill={c('road')} /><path d="M-2400 398H4000M-2400 462H4000" stroke={c('roadEdge')} strokeWidth="4" />
        <path d="M-2400 446H4000" stroke={c('roadLine')} strokeWidth="4" strokeDasharray="46 34" />
        <path d="M-2400 500V464H4000V500z" fill={c('sandShade')} /><path d="M-2400 500V482C-1500 468 -700 492 0 478S1100 494 1700 478 3000 490 4000 476V500z" fill={c('sand')} />
        <g className="max-desk:hidden" transform="translate(1010 366)"><Van /></g>
      </svg>
      <div className="absolute start-4 bottom-[6.4svh] w-[min(48svh,76vw)] desk:start-[max(1.5rem,calc(50%-33rem))]"><Truck /></div>
    </div>);
}
