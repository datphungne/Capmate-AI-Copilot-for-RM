import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type MarqueeProps = {
  children: ReactNode
  className?: string
  reverse?: boolean
  pauseOnHover?: boolean
  vertical?: boolean
  /** Seconds per loop. */
  duration?: number
  repeat?: number
}

/** Looping ticker. Under reduced motion the track stops and wraps as a static list. */
export function Marquee({ children, className, reverse = false, pauseOnHover = false, vertical = false, duration = 30, repeat = 4 }: MarqueeProps) {
  return (
    <div
      className={cn(
        'group flex gap-[var(--marquee-gap)] overflow-hidden p-1 [--marquee-gap:1rem] motion-reduce:flex-wrap motion-reduce:overflow-visible',
        vertical ? 'flex-col' : 'flex-row',
        className,
      )}
      style={{ ['--marquee-duration' as string]: `${duration}s` }}
    >
      {Array.from({ length: repeat }, (_, i) => (
        <div
          key={i}
          aria-hidden={i > 0 || undefined}
          className={cn(
            'flex shrink-0 justify-around gap-[var(--marquee-gap)] motion-reduce:animate-none',
            i > 0 && 'motion-reduce:hidden',
            vertical ? 'animate-marquee-vertical flex-col' : 'animate-marquee flex-row',
            pauseOnHover && 'group-hover:[animation-play-state:paused]',
            reverse && '[animation-direction:reverse]',
          )}
        >
          {children}
        </div>
      ))}
    </div>
  )
}
