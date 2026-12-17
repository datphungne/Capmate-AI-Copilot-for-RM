/**
 * Raw portfolio types, mirroring public/data/portfolio.json (1,350 SME profiles, 25 products).
 *
 * UNITS: every money field named in this file as "thousand VND" is stored in thousand VND (nghin VND)
 * exactly as in the source snapshot. The engine converts to VND once, at the boundary (see src/engine/units.ts).
 * Field names are kept identical to the JSON so the file can be consumed unchanged.
 */

/** Market (neutral, 14 market products) vs VPBank-only advisory scope. */
export type ScopeCode = 'm' | 'v'

export type IndustryCode =
  | 'phan_phoi_fmcg'
  | 'bao_bi'
  | 'co_khi'
  | 'thuc_pham'
  | 'det_may'
  | 'xay_dung'
  | 'ban_le_tmdt'
  | 'logistics'
  | 'go_noi_that'
  | 'nong_san'
  | 'duoc_phan_phoi'
  | 'dich_vu_b2b'
  | 'f_and_b'

export type CollateralType =
  | 'khong'
  | 'hang_ton'
  | 'bat_dong_san'
  | 'may_moc'
  | 'kho_nong_san'
  | 'dat_nong_nghiep'

export type LegalForm = 'TNHH MTV' | 'TNHH' | 'DNTN' | 'CP' | 'Hộ kinh doanh'

export type CicGroup = 1 | 2 | 3 | 4 | 5

/** ISO date string `YYYY-MM-DD`. */
export type IsoDate = string

export type Counterparty =
  | 'sieu_thi'
  | 'nha_may'
  | 'dai_ly_sme'
  | 'nha_nhap_khau'
  | 'doanh_nghiep_fdi'
  | 'san_tmdt'

/** Overdue receivables summary. `top` is the largest overdue invoice (thousand VND). */
export interface OverdueAr {
  n: number
  /** thousand VND */
  a: number
  top: ReceivableItem | null
}

/** Dated receivable (thousand VND). */
export interface ReceivableItem {
  /** thousand VND */
  a: number
  d: IsoDate
  c: Counterparty
}

/** Unconfirmed receivable bucket. */
export interface UnconfirmedAr {
  /** thousand VND */
  a: number
  top: ReceivableItem | null
}

export interface PayableItem {
  d: IsoDate
  /** thousand VND */
  a: number
  st: 'chua_den_han' | 'qua_han'
}

/** Signed, not-yet-delivered order (thousand VND). `adv` = advance already received. */
export interface SalesOrder {
  c: Counterparty
  /** contract value */
  v: number
  /** execution cost the SME must pre-fund (never the gross value) */
  cost: number
  /** delivery date */
  dl: IsoDate
  /** collection date */
  col: IsoDate
  adv: number
}

/** [document label, 1 = present/verified | 0 = missing] */
export type DocEntry = readonly [string, 0 | 1]

export interface Sme {
  id: string
  sc: ScopeCode
  /** 1 = household business (HKD) */
  hkd: 0 | 1
  lh: LegalForm
  ic: IndustryCode
  /** industry label (Vietnamese) */
  in: string
  /** years operating */
  yr: number
  /** months operating */
  mo: number
  /** trailing 12-month revenue, thousand VND */
  rev: number
  /** gross margin ratio */
  gm: number
  /** opex / revenue ratio */
  oxr: number
  /** monthly opex, thousand VND */
  oxm: number
  /** opening available cash B(0), thousand VND */
  cash: number
  cic: CicGroup
  /** 1 = overdue debt flag */
  odu: 0 | 1
  /** primary bank */
  bank: string
  /** total debt, thousand VND */
  debt: number
  /** total credit limit, thousand VND */
  lim: number
  /** unutilised (free) limit, thousand VND */
  limf: number
  /** contracted rate on existing limit (annual ratio) */
  limr: number
  col: CollateralType
  /** collateral value, thousand VND */
  colv: number
  /** harvest cash-in date, empty when not seasonal */
  hv: IsoDate | ''
  /** confirmed AR, thousand VND */
  conf: number
  /** marketplace revenue pending, thousand VND */
  san: number
  /** order execution cost for signed orders, thousand VND */
  ordc: number
  /** export documents value, thousand VND */
  expv: number
  /** 1 = buyer has an SCF programme */
  chain: 0 | 1
  /** 1 = e-invoice user */
  einv: 0 | 1
  /** self-funding buffer days (P07: evidence only, never extends the critical date) */
  self: number
  /** critical AP date, empty when none */
  crit: IsoDate | ''
  /** expected weekly inflow W1..W26, thousand VND */
  in26: readonly number[]
  /** expected weekly outflow W1..W26, thousand VND */
  out26: readonly number[]
  od: OverdueAr
  cf: ReceivableItem | null
  uc: UnconfirmedAr
  ex: ReceivableItem | null
  /** supermarket / chain share of receivables */
  stsh: number
  ap: readonly PayableItem[]
  so: SalesOrder | null
  docs: readonly DocEntry[]
}

export type ProductScope = 'thi_truong' | 'tu_van_vpbank'
export type TargetSegment = 'doanh_nghiep' | 'ho_kinh_doanh' | 'all'
export type CollateralRequirement =
  | 'khong'
  | 'cung'
  | 'hang_ton'
  | 'dat_nong_nghiep'
  | 'tuy_chon'
export type FundingSource =
  | 'han_muc_hien_huu'
  | 'khoan_phai_thu'
  | 'don_hang'
  | 'chung_tu_xuat'
  | 'san_tmdt'
  | 'tsbd_cung'
  | 'hang_ton_hoac_tsbd'
  | 'nong_san'
  | 'chuoi_cung_ung'
  | 'tin_chap'
  | 'tin_chap_co_dieu_kien'

/** Product row exactly as stored in the JSON (all numbers are strings). */
export interface RawProduct {
  ma_san_pham: string
  nha_cung_cap: string
  nhom: string
  ten_san_pham: string
  mo_ta: string
  lai_suat_nam_toi_thieu: string
  lai_suat_nam_toi_da: string
  phi_khoan_vay_pct: string
  so_ngay_giai_ngan: string
  ky_han_toi_da_ngay: string
  han_muc_toi_da_vnd: string
  ty_le_ung_truoc: string
  nguon_tai_san: FundingSource
  cic_toi_da: string
  so_nam_hoat_dong_toi_thieu: string
  doanh_thu_toi_thieu_vnd: string
  yeu_cau_tsbd: CollateralRequirement
  nganh_ap_dung: string
  yeu_cau_chuong_trinh_scf: string
  pham_vi: ProductScope
  doi_tuong: TargetSegment
  so_thang_hoat_dong_toi_thieu: string
  co_so_lai_suat: string
}

/** Product with numeric fields parsed (money in VND). Produced by `parseProduct` in catalogue.ts. */
export interface Product {
  id: string
  lender: string
  group: string
  name: string
  description: string
  rateMin: number
  rateMax: number
  feePct: number
  disbursementDays: number
  maxTenorDays: number
  /** catalogue cap, VND (0 = sentinel: cap comes from the existing free limit) */
  capVnd: number
  advanceRate: number
  source: FundingSource
  maxCic: number
  minYears: number
  minMonths: number
  minRevenueVnd: number
  collateral: CollateralRequirement
  /** `all` or a list of industry codes */
  industries: 'all' | readonly string[]
  requiresScf: boolean
  scope: ProductScope
  segment: TargetSegment
  rateBasis: string
  isVpbank: boolean
  /** true for fictitious fintech lenders (NhanhVon, VonLinhHoat) */
  simulated: boolean
}

export interface RawPortfolio {
  asof: IsoDate
  smes: Sme[]
  prods: RawProduct[]
}

export interface Portfolio {
  asof: IsoDate
  smes: readonly Sme[]
  prods: readonly Product[]
}
