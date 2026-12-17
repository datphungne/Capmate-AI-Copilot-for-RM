import { Link } from 'react-router'
import { cn } from '@/lib/utils'

/** CapMate wordmark with a small cash-curve mark. Links to the landing page. */
export function BrandLogo({ className, to = '/' }: { className?: string; to?: string }) {
  return (
    <Link to={to} aria-label="CapMate, về trang chủ" className={cn('inline-flex items-center gap-2 rounded-input', className)}>
      <span className="grid size-8 place-items-center rounded-input bg-accent text-accent-fg" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 15c3 0 3-7 6-7s3 8 6 8 3-5 6-5" />
        </svg>
      </span>
      <span className="font-display text-lg tracking-tight text-fg">CapMate</span>
    </Link>
  )
}
