import { Bot } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { initials, tint } from '../lib/me'
import { cx } from '../lib/ui'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip'

/** A small button that says what it does when you rest on it. */
export function Tool({ label, keys, on, children, className, side = 'top', ...rest }: { label: string; keys?: string; on?: boolean; side?: 'top' | 'bottom' | 'left' | 'right' } & React.ComponentProps<'button'>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<button type="button" aria-label={label} aria-pressed={on} className={cx('tool', className)} {...rest} />}>{children}</TooltipTrigger>
      <TooltipContent side={side} className="font-medium">{label}{keys && <span className="opacity-60">{keys}</span>}</TooltipContent>
    </Tooltip>
  )
}

export function Menu({ trigger, children, align = 'start', side = 'bottom', width = 220, ...rest }: { trigger: ReactElement; children: ReactNode; align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom' | 'left' | 'right'; width?: number; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <DropdownMenu {...rest}>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align={align} side={side} sideOffset={6} style={{ width }} className="rounded-[10px] p-1.5 shadow-(--shade) ring-line" onClick={(e) => e.stopPropagation()}>{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
export function Item({ icon, children, keys, danger, on, ...rest }: { icon?: ReactNode; children: ReactNode; keys?: string; danger?: boolean; on?: boolean; onClick?: () => void; disabled?: boolean }) {
  return (
    <DropdownMenuItem className={cx('h-8 gap-2.5 rounded-md px-2 [&_svg]:size-4', danger && 'text-(--t-red) focus:text-(--t-red)')} {...rest}>
      {icon !== undefined && <span className="grid w-4 place-items-center text-soft">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {on && <span aria-label="chosen" className="size-1.5 rounded-full bg-ink" />}
      {keys && <span className="key">{keys}</span>}
    </DropdownMenuItem>
  )
}
export const Rule = () => <div role="separator" className="mx-1 my-1.5 h-px bg-line" />

/** Who it is, small and round. */
export const Face = ({ name, agent, size = 24 }: { name: string; agent?: boolean; size?: number }) => (
  <span className="grid flex-none place-items-center rounded-full font-bold text-white" title={name} style={{ width: size, height: size, fontSize: size * 0.42, background: agent ? 'var(--ink)' : tint(name) }}>{agent ? <Bot style={{ width: size * 0.62, height: size * 0.62, color: 'var(--page)' }} /> : initials(name)}</span>
)

/** The page's state as a sign: open, half, full, struck out. A task in the backlog is only dotted in. */
export function StatusSign({ status, className = 'size-3.5' }: { status: string; className?: string }) {
  return (
    <svg viewBox="0 0 14 14" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="7" cy="7" r="5.6" fill={status === 'agreed' ? 'currentColor' : 'none'} strokeDasharray={status === 'backlog' ? '2.2 2.2' : undefined} />
      {status === 'review' && <path d="M7 1.4a5.6 5.6 0 0 1 0 11.2Z" fill="currentColor" stroke="none" />}
      {status === 'agreed' && <path d="m4.4 7.2 1.8 1.8 3.4-4" stroke="var(--page)" strokeLinecap="round" strokeLinejoin="round" />}
      {status === 'outdated' && <path d="m3.1 10.9 7.8-7.8" />}
    </svg>
  )
}

/** The product's own arrow: out, along, and in. */
export function ArrowSign({ className, strokeWidth = 1.9 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 18.5h11.5a3 3 0 0 0 3-3V5" /><path d="m12.8 9.2 4.7-4.7 4.7 4.7" />
    </svg>
  )
}
