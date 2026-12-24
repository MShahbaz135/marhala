import { theme } from '@freight/brand';
export async function savePicture(_box: unknown, strokes: [number, number][][], size: { w: number; h: number }) {
  const el = document.createElement('canvas'); el.width = size.w; el.height = size.h; const g = el.getContext('2d')!; g.fillStyle = theme.color.sheet; g.fillRect(0, 0, size.w, size.h); g.strokeStyle = theme.color.ink; g.lineWidth = 3; g.lineCap = 'round';
  for (const l of strokes) { g.beginPath(); l.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
  return el.toDataURL('image/png');
}
