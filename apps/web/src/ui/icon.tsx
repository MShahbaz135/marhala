import { icons, mirrored, type IconName } from '@freight/brand';
export type { IconName };
export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: 16 | 20 | 24 | 28; className?: string }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={size === 16 ? 2.2 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${mirrored.has(name) ? 'mirror' : ''} ${className}`}><path d={icons[name]} /></svg>;
}
/** The shape alone, for markers on the map. */
export const iconPath = (name: IconName) => icons[name];
