import { businessToken } from './cases'
import type { Sme } from './types'

/**
 * Display names for the screens people read. The organiser's dataset has no company names, so these are
 * illustrative and generated from the industry and the record number. Names live in the UI layer only:
 * the audit log, the engine and everything sent to the AI keep the masked token (BIZ_xxxx).
 */
const PREFIX: Readonly<Record<string, string>> = {
  thuc_pham: 'Thực phẩm',
  duoc_phan_phoi: 'Dược phẩm',
  logistics: 'Vận tải',
  phan_phoi_fmcg: 'Phân phối',
  bao_bi: 'Bao bì',
  f_and_b: 'Nhà hàng',
  nong_san: 'Nông sản',
  xay_dung: 'Xây dựng',
  co_khi: 'Cơ khí',
  go_noi_that: 'Nội thất',
  ban_le_tmdt: 'Bán lẻ',
  dich_vu_b2b: 'Dịch vụ',
  det_may: 'Dệt may',
}

const FIRST = ['An', 'Bảo', 'Bình', 'Cát', 'Đại', 'Đông', 'Đức', 'Gia', 'Hà', 'Hải', 'Hoàng', 'Hồng', 'Hưng', 'Khánh', 'Kim', 'Lam', 'Lâm', 'Long', 'Mai', 'Minh', 'Nam', 'Ngọc', 'Nhật', 'Phú', 'Phúc', 'Quang', 'Sơn', 'Tâm', 'Tân', 'Thái', 'Thanh', 'Thiên', 'Tín', 'Trung', 'Việt', 'Xuân'] as const
const LAST = ['Anh', 'Châu', 'Dương', 'Điền', 'Giang', 'Hào', 'Hiển', 'Hòa', 'Huy', 'Khang', 'Khôi', 'Kiên', 'Lạc', 'Linh', 'Lộc', 'Mỹ', 'Nghi', 'Nguyên', 'Nhân', 'Phong', 'Phước', 'Quân', 'Quý', 'Tài', 'Thành', 'Thắng', 'Thịnh', 'Thuận', 'Tiến', 'Toàn', 'Trí', 'Triều', 'Tùng', 'Uyên', 'Vinh', 'Vượng', 'Vỹ', 'Yên', 'Đạt', 'Hiệp', 'Tường'] as const
/** Coprime with FIRST.length * LAST.length, so neighbouring records get unrelated names and none repeats. */
const STEP = 947

const names = new Map<string, string>([
  ['SME0001', 'Thực phẩm Hương Mộc'],
  ['SME0007', 'Vận tải Bình Lộ'],
  ['SME0009', 'Phân phối Hải Đăng'],
  ['SME1091', 'Cơ khí Trường Khải'],
  ['SME1301', 'Nhà thuốc Tâm Thảo'],
])

function generate(sme: Pick<Sme, 'id' | 'ic' | 'hkd'>): string {
  const slot = (Number(sme.id.replace(/\D/g, '')) * STEP) % (FIRST.length * LAST.length)
  const prefix = sme.hkd === 1 && sme.ic === 'duoc_phan_phoi' ? 'Nhà thuốc' : (PREFIX[sme.ic] ?? 'Công ty')
  return `${prefix} ${FIRST[slot % FIRST.length]} ${LAST[Math.floor(slot / FIRST.length)]}`
}

/** Called once the portfolio is loaded; safe to call again. */
export function registerBusinessNames(smes: readonly Pick<Sme, 'id' | 'ic' | 'hkd'>[]): void {
  for (const sme of smes) if (!names.has(sme.id)) names.set(sme.id, generate(sme))
}

/** Name shown to people. Falls back to the masked token for manual cases or before data is loaded. */
export function businessName(id: string, fallback: string = businessToken(id)): string {
  return names.get(id) ?? fallback
}

/** Replaces the masked token of one client with its display name inside a sentence. */
export function withBusinessName(text: string, caseId: string | null): string {
  if (!caseId) return text
  const token = businessToken(caseId)
  return token ? text.replaceAll(token, businessName(caseId)) : text
}
