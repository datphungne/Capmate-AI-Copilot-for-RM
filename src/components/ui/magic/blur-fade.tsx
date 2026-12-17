import { useRef, type ReactNode } from 'react'
import { motion, useInView, useReducedMotion } from 'motion/react'

export type BlurFadeProps = {
  children: ReactNode
  className?: string
  /** Seconds. */
  delay?: number
  /** Seconds, kept within 0.15-0.3 per the motion standard. */
  duration?: number
  /** Vertical offset in px. */
  offset?: number
  inView?: boolean
}

/** Fades and rises content in. Animates opacity and transform only; static when reduced motion is on. */
export function BlurFade({ children, className, delay = 0, duration = 0.25, offset = 8, inView = false }: BlurFadeProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const seen = useInView(ref, { once: true, margin: '-40px' })
  const show = !inView || seen
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, y: offset }}
      animate={show ? { opacity: 1, y: 0 } : { opacity: 0, y: offset }}
      transition={{ delay, duration, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}
