import land from './land.json';

/** Coast and borders around Saudi Arabia, [lng, lat]. Made from Natural Earth, which is in the public domain. */
export const LAND = land as unknown as Record<string, [number, number][][]>;

/**
 * Main highways as a few points each, [lat, lng]. Close enough for the built-in map and the demo trucks.
 * They are not for navigation: Google Maps draws the real roads when a key is set.
 */
export const ROADS: Record<string, [number, number][]> = {
  'Riyadh-Jeddah': [[24.7136, 46.6753], [24.55, 46.42], [24.28, 45.92], [24.07, 45.28], [23.95, 44.60], [23.92, 43.95], [23.72, 43.25], [23.25, 42.55], [22.75, 41.85], [22.25, 41.15], [21.75, 40.62], [21.45, 40.42], [21.42, 40.05], [21.42, 39.75], [21.46, 39.45], [21.4858, 39.1925]],
  'Riyadh-Dammam': [[24.7136, 46.6753], [24.85, 46.98], [25.05, 47.45], [25.25, 47.95], [25.45, 48.45], [25.70, 48.95], [25.95, 49.35], [26.18, 49.72], [26.4207, 50.0888]],
  'Riyadh-Buraydah': [[24.7136, 46.6753], [25.05, 46.30], [25.55, 45.75], [25.90, 45.20], [26.10, 44.60], [26.326, 43.975]],
  'Buraydah-Hail': [[26.326, 43.975], [26.75, 43.35], [27.15, 42.55], [27.5114, 41.7208]],
  'Hail-Tabuk': [[27.5114, 41.7208], [27.75, 40.60], [27.65, 39.30], [27.95, 37.90], [28.3838, 36.555]],
  'Buraydah-Madinah': [[26.326, 43.975], [25.90, 43.10], [25.40, 42.10], [24.95, 41.05], [24.60, 40.25], [24.5247, 39.5692]],
  'Jeddah-Madinah': [[21.4858, 39.1925], [22.10, 39.28], [22.75, 39.22], [23.40, 39.35], [24.00, 39.42], [24.5247, 39.5692]],
  'Jeddah-Yanbu': [[21.4858, 39.1925], [22.10, 39.10], [22.75, 38.98], [23.35, 38.72], [23.80, 38.42], [24.0895, 38.0618]],
  'Yanbu-Tabuk': [[24.0895, 38.0618], [25.05, 37.30], [26.25, 36.50], [27.35, 35.75], [28.3838, 36.555]],
  'Dammam-Jubail': [[26.4207, 50.0888], [26.70, 49.88], [27.0046, 49.646]],
  'Dammam-AlHofuf': [[26.4207, 50.0888], [26.05, 49.90], [25.70, 49.72], [25.3647, 49.5865]],
  'Riyadh-AlHofuf': [[24.7136, 46.6753], [24.70, 47.25], [24.85, 47.95], [25.10, 48.75], [25.3647, 49.5865]],
  'Taif-Abha': [[21.2703, 40.4158], [20.60, 41.05], [19.95, 41.60], [19.10, 42.10], [18.2164, 42.5053]],
  'Abha-Jazan': [[18.2164, 42.5053], [17.75, 42.35], [17.30, 42.45], [16.8892, 42.5511]],
  'Abha-Najran': [[18.2164, 42.5053], [18.10, 43.10], [17.75, 43.65], [17.4933, 44.1277]],
  'Riyadh-Najran': [[24.7136, 46.6753], [23.95, 46.95], [22.80, 46.60], [21.60, 45.85], [20.45, 45.05], [19.10, 44.40], [17.4933, 44.1277]],
  'Jeddah-Jazan': [[21.4858, 39.1925], [20.60, 40.00], [19.70, 40.75], [18.75, 41.35], [17.75, 41.95], [16.8892, 42.5511]],
};

type P = [number, number];
/** A smooth line through the points, so roads and demo trips have no sharp corners. */
export function smooth(points: P[], steps = 8): P[] {
  const out: P[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] ?? p2;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, f = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
/** The road between two cities in either direction, or null. */
export function roadBetween(from: string, to: string): P[] | null {
  const key = (s: string) => s.replace(/\s/g, '');
  const direct = ROADS[`${key(from)}-${key(to)}`], back = ROADS[`${key(to)}-${key(from)}`];
  return direct ? smooth(direct) : back ? smooth([...back].reverse()) : null;
}

