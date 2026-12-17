import { useId } from 'react'
import { cn } from '@/lib/utils'

interface CashSparklineProps {
  /** B[0..26], VND */
  balances: readonly number[]
  width?: number
  height?: number
  className?: string
  /** accessible summary; the sparkline is decorative when omitted */
  label?: string
}

/** Tiny 26-week balance line. Area below zero is tinted red, the zero line is drawn. Pure SVG. */
export function CashSparkline({ balances, width = 120, height = 32, className, label }: CashSparklineProps) {
  const clipId = useId()
  const min = Math.min(0, ...balances)
  const max = Math.max(0, ...balances)
  const span = max - min || 1
  const pad = 2
  const x = (i: number) => pad + (i / Math.max(1, balances.length - 1)) * (width - pad * 2)
  const y = (v: number) => pad + ((max - v) / span) * (height - pad * 2)
  const zero = y(0)
  const line = balances.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = `${line} L${x(balances.length - 1).toFixed(1)},${zero.toFixed(1)} L${x(0).toFixed(1)},${zero.toFixed(1)} Z`
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn('overflow-visible', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={`${clipId}-neg`}>
          <rect x={0} y={zero} width={width} height={Math.max(0, height - zero)} />
        </clipPath>
        <clipPath id={`${clipId}-pos`}>
          <rect x={0} y={0} width={width} height={Math.max(0, zero)} />
        </clipPath>
      </defs>
      <path d={area} fill="var(--accent)" opacity={0.12} clipPath={`url(#${clipId}-pos)`} />
      <path d={area} fill="var(--danger)" opacity={0.18} clipPath={`url(#${clipId}-neg)`} />
      <line x1={0} x2={width} y1={zero} y2={zero} stroke="var(--border-strong)" strokeWidth={1} strokeDasharray="2 2" />
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth={1.75} strokeLinejoin="round" clipPath={`url(#${clipId}-pos)`} />
      <path d={line} fill="none" stroke="var(--danger)" strokeWidth={1.75} strokeLinejoin="round" clipPath={`url(#${clipId}-neg)`} />
    </svg>
  )
}
