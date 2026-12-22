import type { Product, RawProduct } from './types'

/**
 * Product catalogue (25 products, 03 Dec 2026 snapshot) with parsing and Vietnamese labels.
 * Catalogue rates are synthetic except dated public items (BRD A04); NhanhVon and VonLinhHoat are simulated lenders.
 * Money fields are VND (the source catalogue already stores VND, unlike the SME records which are thousand VND).
 */

/** Vietnamese label of a product group (`nhom`). */
export const GROUP_LABELS: Readonly<Record<string, string>> = {
  han_muc_san_co: 'Hạn mức sẵn có',
  thau_chi: 'Thấu chi',
  vay_von_luu_dong: 'Vay vốn lưu động',
  bao_thanh_toan: 'Bảo lãnh/bao thanh toán công nợ',
  tai_tro_don_hang: 'Tài trợ đơn hàng',
  tai_tro_chuoi: 'Tài trợ chuỗi cung ứng',
  xuat_khau: 'Tài trợ xuất khẩu',
  nong_nghiep: 'Tài trợ nông nghiệp',
  tmdt: 'Ứng doanh thu sàn TMĐT',
  fintech: 'Fintech (mô phỏng)',
}

export function groupLabel(group: string): string {
  return GROUP_LABELS[group] ?? group
}

export function parseProduct(r: RawProduct): Product {
  return {
    id: r.ma_san_pham,
    lender: r.nha_cung_cap,
    group: r.nhom,
    name: r.ten_san_pham,
    description: r.mo_ta,
    rateMin: Number(r.lai_suat_nam_toi_thieu),
    rateMax: Number(r.lai_suat_nam_toi_da),
    feePct: Number(r.phi_khoan_vay_pct),
    disbursementDays: Number(r.so_ngay_giai_ngan),
    maxTenorDays: Number(r.ky_han_toi_da_ngay),
    capVnd: Number(r.han_muc_toi_da_vnd),
    advanceRate: Number(r.ty_le_ung_truoc),
    source: r.nguon_tai_san,
    maxCic: Number(r.cic_toi_da),
    minYears: Number(r.so_nam_hoat_dong_toi_thieu),
    minMonths: Number(r.so_thang_hoat_dong_toi_thieu),
    minRevenueVnd: Number(r.doanh_thu_toi_thieu_vnd),
    collateral: r.yeu_cau_tsbd,
    industries: r.nganh_ap_dung === 'all' ? 'all' : r.nganh_ap_dung.split('|'),
    requiresScf: r.yeu_cau_chuong_trinh_scf === '1',
    scope: r.pham_vi,
    segment: r.doi_tuong,
    rateBasis: r.co_so_lai_suat,
    isVpbank: r.nha_cung_cap === 'VPBank',
    simulated: r.nha_cung_cap.includes('giả lập'),
  }
}

/** Loaded from /api/products before the UI renders. */
export const CATALOGUE: Product[] = []

export function hydrateCatalogue(raw: readonly RawProduct[]): void {
  CATALOGUE.splice(0, CATALOGUE.length, ...raw.map(parseProduct))
}

export function findProduct(id: string): Product | undefined {
  return CATALOGUE.find((p) => p.id === id)
}
