/** The top of the scale: whole numbers on all four lines, and little empty room. */
export function scaleTop(max: number) {
  const raw = Math.max(max, 4) / 4, power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].map((x) => x * power).find((x) => x >= raw && x % 1 === 0) ?? 10 * power) * 4;
}
