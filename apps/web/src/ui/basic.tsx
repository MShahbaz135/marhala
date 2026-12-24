'use client';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { Icon, IconName } from './icon';

const LOOK = {
  main: 'bg-accent text-on-accent hover:bg-accent-press', soft: 'bg-control text-ink hover:bg-control-press', plain: 'bg-transparent text-ink hover:bg-control',
  ink: 'bg-ink text-on-ink hover:opacity-90', danger: 'bg-danger-soft text-danger hover:bg-danger hover:text-on-accent',
} as const;
type Look = { look?: keyof typeof LOOK; icon?: IconName; iconEnd?: IconName; small?: boolean; full?: boolean };
const shape = ({ look = 'soft', small, full }: Look, extra = '') => `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-pill font-medium transition-colors disabled:opacity-45 ${small ? 'h-11 px-4' : 'h-12 px-6'} ${full ? 'w-full' : ''} ${LOOK[look]} ${extra}`;

/** Every button. One `look="main"` on a screen: the thing people came for. `busy` keeps the size and blocks a second press. */
export function Button({ look, icon, iconEnd, small, full, busy, children, className, type = 'button', ...rest }: Look & { busy?: boolean } & ComponentProps<'button'>) {
  return <button type={type} {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined} className={shape({ look, small, full }, `${busy ? 'breathe' : ''} ${className ?? ''}`)}>{icon && <Icon name={icon} />}{children}{iconEnd && <Icon name={iconEnd} />}</button>;
}
/** Looks like a button, goes to a page. */
export function ButtonLink({ look, icon, iconEnd, small, full, children, className, ...rest }: Look & ComponentProps<typeof Link>) {
  return <Link {...rest} className={shape({ look, small, full }, className as string)}>{icon && <Icon name={icon} />}{children}{iconEnd && <Icon name={iconEnd} />}</Link>;
}
export function IconButton({ icon, label, look = 'soft', className = '', ...rest }: { icon: IconName; label: string; look?: keyof typeof LOOK } & ComponentProps<'button'>) {
  return <button type="button" title={label} aria-label={label} {...rest} className={`grid size-11 shrink-0 place-items-center rounded-pill transition-colors disabled:opacity-45 ${LOOK[look]} ${className}`}><Icon name={icon} /></button>;
}
export function TextLink({ className = '', ...rest }: ComponentProps<typeof Link>) { return <Link {...rest} className={`rounded-small font-medium text-accent underline-offset-4 hover:underline ${className}`} />; }

const TAG = { calm: 'bg-control text-ink', good: 'bg-success-soft text-success', warn: 'bg-warning-soft text-warning', bad: 'bg-danger-soft text-danger', accent: 'bg-accent-soft text-accent-press' } as const;
/** A word about a record, such as "Waiting for approval". What a truck does now is an `EventTag`. */
export function Tag({ kind = 'calm', children }: { kind?: keyof typeof TAG; children: ReactNode }) { return <span className={`inline-flex items-center rounded-pill px-3 py-1 text-tiny font-medium whitespace-nowrap ${TAG[kind]}`}>{children}</span>; }

const NOTICE = { info: ['bg-accent-soft text-ink', 'info'], good: ['bg-success-soft text-success', 'check'], warn: ['bg-warning-soft text-warning', 'warning'], bad: ['bg-danger-soft text-danger', 'warning'] } as const;
/** A message that belongs to the page. A message about something that just happened is a `toast`. */
export function Notice({ kind = 'info', children, action }: { kind?: keyof typeof NOTICE; children: ReactNode; action?: ReactNode }) {
  return <div role={kind === 'bad' ? 'alert' : 'status'} className={`flex flex-wrap items-center gap-3 rounded-card px-5 py-3.5 ${NOTICE[kind][0]}`}><Icon name={NOTICE[kind][1]} /><div className="min-w-0 flex-1 basis-60">{children}</div>{action}</div>;
}
export const Skeleton = ({ className = 'h-5 w-40' }: { className?: string }) => <span aria-hidden className={`breathe block rounded-small bg-control ${className}`} />;
/** A phone number, code, plate or time: always left to right, also inside Arabic. */
export const Code = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={className}><bdi dir="ltr">{children}</bdi></span>;
/** A name in one line. An English name inside an Arabic page is cut at its own end, and still stands on the right side. */
export const Cut = ({ children, className = '', at = 'start' }: { children: ReactNode; className?: string; at?: 'start' | 'center' | 'end' }) => <span className={`flex min-w-0 ${at === 'center' ? 'justify-center' : at === 'end' ? 'justify-end' : ''} ${className}`}><span dir="auto" className="min-w-0 truncate">{children}</span></span>;
