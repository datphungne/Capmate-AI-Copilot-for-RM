import { useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

export type BorderBeamProps = {
  className?: string
  /** Beam length in px. */
  size?: number
  /** Seconds per lap. */
  duration?: number
}

/** Decorative light that travels around the parent's border. Parent must be `relative` with rounded corners. */
export function BorderBeam({ className, size = 80, duration = 8 }: BorderBeamProps) {
  const reduce = useReducedMotion()
  if (reduce) return null
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]"
    >
      <div
        className={cn('absolute aspect-square animate-border-beam bg-gradient-to-l from-accent via-accent to-transparent', className)}
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${size}px)`,
          ['--beam-duration' as string]: `${duration}s`,
        }}
      />
    </div>
  )
}
