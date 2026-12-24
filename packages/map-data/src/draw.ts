import { LAND, ROADS, smooth } from './data';

/* The built-in map, drawn the same way by the web and the phone app. */
export type XY = [x: number, y: number];
type Geo = [lng: number, lat: number];

// ----- Mercator, 48 units for one degree -----
const K = 48, RAD = Math.PI / 180, mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD, TOP = mercator(33);
export const project = (lat: number, lng: number): XY => [(lng - 33) * K, (TOP - mercator(lat)) * K];
const path = (rings: Geo[][]) => rings.map((r) => `M${r.map(([lng, lat]) => project(lat, lng).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');
const sameWay = (r: Geo[]) => r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]!; return a + x * v - u * y; }, 0) < 0 ? [...r].reverse() : r;
const others = Object.entries(LAND).filter(([k]) => k !== 'SA').flatMap(([, r]) => r).map(sameWay);
/** The source map is cut at a box (31 to 61 east, 11 to 35 north). These rough shapes go on behind the cut, without a border line, so a large screen shows no straight edge. */
const far = ([
  [[31.1, 31.45], [29, 30.9], [25, 31.6], [20.1, 32.3], [19, 30.4], [15.4, 32.3], [11, 33.4], [10.5, 37], [5, 36.8], [5, -5], [40, -5], [41.6, -1.8], [44.5, 1.7], [48, 4.6], [50, 8], [51.2, 11.1], [31.1, 11.1]],
  [[35.9, 34.9], [35.8, 36.2], [36.1, 36.8], [34, 36.3], [32.3, 36.1], [30.6, 36.8], [28, 36.7], [26.4, 38.2], [26.2, 40.4], [22.8, 40.4], [22.6, 37], [21, 38.6], [19.5, 41.5], [13.6, 45.6], [12.4, 44.2], [16, 41.6], [18.4, 40], [16.4, 38], [12, 42], [9, 44.3], [5, 43.2], [5, 52], [90, 52], [90, 34.9]],
  [[60.9, 25.2], [66.5, 25.2], [68, 23.6], [70, 21], [72.8, 20], [73.5, 16], [75.5, 11.5], [77.5, 8], [80, 13], [82, 16.5], [87, 21.3], [90, 22], [90, 52], [60.9, 52]],
] as Geo[][]).map(sameWay);
export const MAP = { land: path(LAND.SA!), others: path(others), far: path(far), roads: Object.values(ROADS).map((r) => `M${smooth(r).map(([lat, lng]) => project(lat, lng).map((v) => v.toFixed(1)).join(' ')).join('L')}`).join('') };
export const COUNTRY: XY[] = [[90, 120], [1070, 850]];

export type Pad = { l: number; r: number; t: number; b: number };
/** Where the camera must stand to see these points in the free part of the screen. */
export function frame(points: XY[], w: number, h: number, pad: Pad, max = 5) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), a = Math.min(...xs), b = Math.min(...ys), c = Math.max(...xs), d = Math.max(...ys);
  const z = Math.min(max, Math.max(80, w - pad.l - pad.r) / (c - a + 1), Math.max(80, h - pad.t - pad.b) / (d - b + 1));
  return { x: (a + c) / 2 - (pad.l - pad.r) / 2 / z, y: (b + d) / 2 - (pad.t - pad.b) / 2 / z, z };
}
