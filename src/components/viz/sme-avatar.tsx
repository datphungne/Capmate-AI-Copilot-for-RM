import {
  Boxes,
  Building2,
  Factory,
  HardHat,
  type LucideIcon,
  Package,
  Pill,
  Shirt,
  ShoppingBag,
  Sofa,
  Store,
  Truck,
  UtensilsCrossed,
  Wheat,
} from 'lucide-react'
import type { IndustryCode } from '@/data/types'
import { cn } from '@/lib/utils'

const INDUSTRY_ICON: Readonly<Record<IndustryCode, LucideIcon>> = {
  phan_phoi_fmcg: Boxes,
  bao_bi: Package,
  co_khi: Factory,
  thuc_pham: UtensilsCrossed,
  det_may: Shirt,
  xay_dung: HardHat,
  ban_le_tmdt: ShoppingBag,
  logistics: Truck,
  go_noi_that: Sofa,
  nong_san: Wheat,
  duoc_phan_phoi: Pill,
  dich_vu_b2b: Building2,
  f_and_b: UtensilsCrossed,
}

interface SmeAvatarProps {
  industry: IndustryCode
  hkd?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
  onDark?: boolean
}

const SIZE = { sm: 'size-8 rounded-md [&_svg]:size-4', md: 'size-10 rounded-lg [&_svg]:size-5', lg: 'size-14 rounded-xl [&_svg]:size-7' } as const

/** Industry mark for a business. Identity comes from the icon, not a colour, so it reads the same in every theme. */
export function SmeAvatar({ industry, hkd = false, size = 'md', className, onDark = false }: SmeAvatarProps) {
  const Icon = hkd ? Store : INDUSTRY_ICON[industry]
  return (
    <span
      aria-hidden
      className={cn(
        'inline-grid shrink-0 place-items-center border',
        onDark ? 'border-white/15 bg-white/10 text-white' : 'border-border-subtle bg-gradient-to-br from-surface-sunken to-surface-raised text-fg-muted',
        SIZE[size],
        className,
      )}
    >
      <Icon strokeWidth={1.75} />
    </span>
  )
}
