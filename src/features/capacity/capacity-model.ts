import type { Sme } from '@/data/types'
import { toVnd } from '@/engine/units'

/**
 * Borrowing-capacity map ("bản đồ năng lực vay"), built on the BRD Capacity Ledger:
 * every limit, invoice, order and asset is counted once; a PO counts only its execution cost.
 *
 * Three layers, from the customer's point of view:
 *  - ready:    Tier A, usable now (unused VPBank limit)
 *  - proven:   Tier B, backed by evidence (confirmed AR, export docs, marketplace, verified order cost, certified stock)
 *  - unlock:   Tier C, not counted yet; each item names the one step that would make it count
 * Collateral is shown beside the bar: it backs a loan, it is not cash.
 *
 * This is a map of evidence, not an approved amount (No Implied Approval).
 */

export type CapLayer = 'ready' | 'proven' | 'unlock'

export interface CapSource {
  key: string
  label: string
  layer: CapLayer
  /** VND */
  value: number
  /** for `unlock` items: the single step that would move it into `proven` */
  unlock?: string
}

export interface CapacityMapModel {
  sources: readonly CapSource[]
  ready: number
  proven: number
  unlock: number
  /** VND, the amount the forecast says is needed (N); 0 when nothing is needed */
  need: number
  /** collateral, VND, 0 when none or when it is inventory (inventory sits in the bar) */
  collateral: number
  collateralLabel: string | null
  /** ready + proven covers the need */
  firmCovers: boolean
  /** ready + proven + unlock covers the need */
  unlockCovers: boolean
}

const COL_LABEL: Readonly<Record<string, string>> = {
  bat_dong_san: 'Bất động sản',
  may_moc: 'Máy móc thiết bị',
  kho_nong_san: 'Kho nông sản',
  dat_nong_nghiep: 'Đất nông nghiệp',
}

export interface CapacityInput {
  sme: Sme
  /** N, VND */
  need: number
  ocrVerified: boolean
  stockCertified: boolean
}

export function buildCapacityMap({ sme, need, ocrVerified, stockCertified }: CapacityInput): CapacityMapModel {
  const out: CapSource[] = []
  const add = (s: CapSource) => {
    if (s.value > 0) out.push(s)
  }
  add({ key: 'limit', label: 'Hạn mức còn trống', layer: 'ready', value: toVnd(sme.limf) })
  add({ key: 'ar', label: 'Công nợ bên mua đã xác nhận', layer: 'proven', value: toVnd(sme.conf) })
  add({ key: 'export', label: 'Chứng từ xuất khẩu', layer: 'proven', value: toVnd(sme.expv) })
  add({ key: 'mkt', label: 'Tiền sàn TMĐT chờ về', layer: 'proven', value: toVnd(sme.san) })
  add(
    ocrVerified
      ? { key: 'order', label: 'Chi phí làm đơn hàng đã ký', layer: 'proven', value: toVnd(sme.ordc) }
      : { key: 'order', label: 'Chi phí làm đơn hàng đã ký', layer: 'unlock', value: toVnd(sme.ordc), unlock: 'Chụp hợp đồng gửi lên, chuyên viên xác nhận số liệu' },
  )
  if (sme.col === 'hang_ton')
    add(
      stockCertified
        ? { key: 'stock', label: 'Hàng tồn kho đã chứng nhận', layer: 'proven', value: toVnd(sme.colv) }
        : { key: 'stock', label: 'Hàng tồn kho', layer: 'unlock', value: toVnd(sme.colv), unlock: 'Gửi danh sách hàng tồn để RM chứng nhận' },
    )
  add({ key: 'unconf', label: 'Công nợ chưa được xác nhận', layer: 'unlock', value: toVnd(sme.uc.a), unlock: 'Xin bên mua xác nhận công nợ' })

  const sum = (l: CapLayer) => out.filter((s) => s.layer === l).reduce((t, s) => t + s.value, 0)
  const ready = sum('ready')
  const proven = sum('proven')
  const unlock = sum('unlock')
  const hasCollateral = sme.col !== 'khong' && sme.col !== 'hang_ton' && sme.colv > 0
  return {
    sources: out,
    ready,
    proven,
    unlock,
    need: Math.max(0, need),
    collateral: hasCollateral ? toVnd(sme.colv) : 0,
    collateralLabel: hasCollateral ? (COL_LABEL[sme.col] ?? sme.col) : null,
    firmCovers: ready + proven >= need,
    unlockCovers: ready + proven + unlock >= need,
  }
}
