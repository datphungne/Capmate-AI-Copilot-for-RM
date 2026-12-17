import { useEffect, useRef } from 'react'
import { animate, useInView, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'

export type NumberTickerProps = {
  value: number
  from?: number
  /** Seconds, 0.15-0.3 is typical for UI; counters may run a little longer. */
  duration?: number
  className?: string
  /** Custom formatter, e.g. `formatVnd`. Defaults to vi-VN grouping. */
  format?: (n: number) => string
}

const defaultFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

/** Counts up to `value` when scrolled into view. Shows the final value immediately under reduced motion. */
export function NumberTicker({ value, from = 0, duration = 0.9, className, format }: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const inView = useInView(ref, { once: true, margin: '0px' })
  const fmt = format ?? ((n: number) => defaultFormat.format(Math.round(n)))

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (reduce || !inView) {
      node.textContent = fmt(reduce ? value : from)
      return
    }
    const controls = animate(from, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        node.textContent = fmt(v)
      },
    })
    return () => controls.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, from, duration, reduce, inView])

  return (
    <span ref={ref} className={cn('font-figure', className)} aria-label={fmt(value)}>
      {fmt(from)}
    </span>
  )
}
