import type { IsoDate, Sme } from '../data/types'
import type { Forecast, WhatIfDeltas } from './types'

export const DOC_CIC_AUTH = 'Giấy ủy quyền tra cứu CIC'
export const DOC_TAX = 'Tờ khai thuế 12 tháng gần nhất'
export const DOC_STATEMENT = 'Sao kê tài khoản thanh toán 12 tháng'

/**
 * Working copy of one SME in VND, with What-If adjustments applied.
 * Built by `buildView` in analyze.ts; consumed by rules, sizing and scoring.
 */
export interface CaseView {
  caseId: string
  sme: Sme
  /** VND */
  opening: number
  inflows: readonly number[]
  outflows: readonly number[]
  opexMonthly: number
  revenue: number
  freeLimit: number
  confirmedAr: number
  orderCost: number
  orderValue: number
  exportDocs: number
  marketplacePending: number
  collateralValue: number
  debt: number
  /** Circular 39 documents verified (after optional upload) */
  docsVerified: number
  docsTotal: number
  missingDocs: readonly string[]
  /** signed order counted as an extra evidence item (Tier B once OCR-verified) */
  hasOrder: boolean
  ocrVerified: boolean
  stockCertified: boolean
  repaymentDated: boolean
  criticalDate: IsoDate | null
  deltas: WhatIfDeltas
  forecast: Forecast
}
