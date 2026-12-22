import type { Product, Sme } from '../data/types'
import { DOC_CIC_AUTH, DOC_TAX, type CaseView } from './view'
import { factId, type FactStore } from './facts'
import type { RuleId, RuleResult, RuleState } from './types'
import { vndShort } from './text'

const HARD: readonly string[] = ['bat_dong_san', 'may_moc', 'so_tiet_kiem']

export const RULE_TITLES: Readonly<Record<RuleId, string>> = {
  A01: 'Phạm vi tư vấn và nhóm khách hàng',
  A02: 'Nhóm nợ CIC và nợ quá hạn',
  A03: 'Thời gian hoạt động tối thiểu',
  A04: 'Doanh thu 12 tháng tối thiểu',
  A05: 'Ngành nghề áp dụng',
  A06: 'Điều kiện liên kết sản phẩm',
  A07: 'Chương trình tài trợ chuỗi (SCF)',
  A08: 'Tài sản bảo đảm bắt buộc',
  A09: 'Nguồn tài trợ được xác minh',
  A10: 'Quy tắc vay tín chấp P-VPB-REV',
}

export const RULE_IDS: readonly RuleId[] = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10']

function res(
  caseId: string,
  product: Product,
  rule: RuleId,
  state: RuleState,
  reason: string,
  remediation: string | null,
): RuleResult {
  return {
    rule,
    title: RULE_TITLES[rule],
    state,
    reason,
    remediation: state === 'FAIL' || state === 'UNKNOWN' ? remediation : null,
    factId: factId(caseId, product.id, rule),
  }
}

/** Is the product inside the advisory scope of the SME (BR-SCOPE-01)? */
export function inScope(sme: Sme, p: Product): boolean {
  return sme.sc === 'm' ? p.scope === 'thi_truong' : p.isVpbank
}

/** Verified funding-source value in VND (Infinity = not source-limited). Capacity Ledger input (BR-ELIG-02). */
export function sourceValue(v: CaseView, p: Product): number {
  switch (p.source) {
    case 'han_muc_hien_huu':
      return v.freeLimit
    case 'khoan_phai_thu':
      return v.confirmedAr
    case 'don_hang':
      return v.orderCost
    case 'chung_tu_xuat':
      return v.exportDocs
    case 'san_tmdt':
      return v.marketplacePending
    case 'tsbd_cung':
    case 'hang_ton_hoac_tsbd':
    case 'nong_san':
      return v.collateralValue
    case 'chuoi_cung_ung':
      return Infinity
    default:
      return v.marketplacePending > 0 ? 0 : Infinity
  }
}

function missingSourceText(p: Product): { reason: string; fix: string } {
  switch (p.source) {
    case 'han_muc_hien_huu':
      return { reason: 'Không còn hạn mức trống để giải ngân', fix: 'Chờ hạn mức được hoàn trả hoặc đề nghị ngân hàng cấp hạn mức bổ sung.' }
    case 'khoan_phai_thu':
      return { reason: 'Chưa có công nợ được bên mua xác nhận', fix: 'Xin xác nhận công nợ của bên mua (Tier B) hoặc tải hoá đơn đã được bên mua chấp nhận.' }
    case 'don_hang':
      return { reason: 'Chưa có hợp đồng/đơn hàng đã ký, chưa giao', fix: 'Tải hợp đồng đã ký để OCR xác minh nguồn trả nợ (ví dụ DH-SME0001-01), RM xác nhận.' }
    case 'chung_tu_xuat':
      return { reason: 'Không có bộ chứng từ xuất khẩu', fix: 'Bổ sung chứng từ xuất khẩu hợp lệ (L/C, vận đơn, hoá đơn thương mại).' }
    case 'san_tmdt':
      return { reason: 'Không có doanh thu sàn TMĐT chờ về', fix: 'Chỉ áp dụng khi có doanh thu sàn chờ đối soát; xem sản phẩm khác.' }
    case 'tin_chap':
    case 'tin_chap_co_dieu_kien':
      return { reason: 'Doanh thu sàn đang chờ về, dùng kênh ứng doanh thu sàn thay cho vay tín chấp', fix: 'Dùng sản phẩm ứng doanh thu sàn TMĐT hoặc chờ doanh thu sàn về tài khoản.' }
    default:
      return { reason: 'Không có nguồn tài trợ được xác minh phù hợp', fix: 'Bổ sung tài sản, hàng tồn hoặc công nợ được xác minh.' }
  }
}

/** Evaluate Appendix A rules A01..A10 for one product. Four states; FAIL > UNKNOWN > PASS. */
export function evaluateRules(v: CaseView, p: Product): RuleResult[] {
  const s = v.sme
  const id = v.caseId
  const out: RuleResult[] = []
  const na = (rule: RuleId, note: string) => out.push(res(id, p, rule, 'N/A', note, null))
  const pass = (rule: RuleId, note: string) => out.push(res(id, p, rule, 'PASS', note, null))
  const fail = (rule: RuleId, reason: string, fix: string) => out.push(res(id, p, rule, 'FAIL', reason, fix))
  const unknown = (rule: RuleId, reason: string, fix: string) => out.push(res(id, p, rule, 'UNKNOWN', reason, fix))

  // A01 scope / segment
  if (s.sc === 'm' && p.scope === 'tu_van_vpbank')
    fail('A01', 'Sản phẩm chỉ tư vấn trong phạm vi VPBank, nằm ngoài phạm vi tư vấn thị trường', 'Chỉ so sánh sản phẩm thị trường; dùng P-VPB-REV làm phương án thay thế VPBank gần nhất.')
  else if (s.sc === 'v' && !p.isVpbank)
    fail('A01', 'Không phải sản phẩm của VPBank, nằm ngoài phạm vi tư vấn', 'Hồ sơ thuộc phạm vi VPBank: chỉ báo nợ ngoài VPBank như bối cảnh, không đề xuất sản phẩm ngoài.')
  else if (s.hkd === 1 && p.segment === 'doanh_nghiep')
    fail('A01', 'Sản phẩm chỉ dành cho doanh nghiệp, không dành cho hộ kinh doanh', 'Hộ kinh doanh dùng sản phẩm dành cho hộ kinh doanh hoặc nhóm "tất cả" (ví dụ P-VPB-HKD).')
  else if (s.hkd === 0 && p.segment === 'ho_kinh_doanh')
    fail('A01', 'Sản phẩm chỉ dành cho hộ kinh doanh', 'Doanh nghiệp dùng sản phẩm dành cho doanh nghiệp.')
  else pass('A01', 'Đúng phạm vi và nhóm khách hàng')

  // A02 CIC / overdue
  if (s.odu === 1)
    fail('A02', 'Đang có nợ quá hạn', 'Thanh toán khoản quá hạn và có xác nhận mới từ CIC; trong thời gian này chỉ tư vấn cách không cần vay.')
  else if (s.cic > p.maxCic)
    fail('A02', `CIC nhóm ${s.cic}, sản phẩm nhận tối đa nhóm ${p.maxCic}`, 'Cải thiện nhóm nợ CIC theo lộ trình trả nợ; trong thời gian này dùng cách không cần vay.')
  else if (v.missingDocs.includes(DOC_CIC_AUTH))
    unknown('A02', 'Chưa có giấy ủy quyền tra cứu CIC nên chưa xác minh được nhóm nợ', 'Thu giấy ủy quyền tra cứu CIC (đồng ý phạm vi cic).')
  else pass('A02', `CIC nhóm ${s.cic} ≤ ${p.maxCic}, không quá hạn`)

  // A03 operating period
  if (s.mo < p.minMonths || s.yr < p.minYears)
    fail('A03', `Cần hoạt động tối thiểu ${p.minMonths} tháng (${p.minYears} năm)`, 'Chờ đủ thời gian hoạt động tối thiểu hoặc chọn sản phẩm có điều kiện thấp hơn.')
  else pass('A03', `Hoạt động ${s.mo} tháng ≥ ${p.minMonths}`)

  // A04 revenue
  if (p.minRevenueVnd <= 0) na('A04', 'Sản phẩm không đặt ngưỡng doanh thu')
  else if (v.revenue < p.minRevenueVnd)
    fail('A04', `Doanh thu 12 tháng ${vndShort(v.revenue)} dưới ngưỡng ${vndShort(p.minRevenueVnd)}`, 'Bổ sung bằng chứng doanh thu (sao kê, hoá đơn điện tử) hoặc chọn sản phẩm có ngưỡng thấp hơn.')
  else if (s.hkd === 1 && v.missingDocs.includes(DOC_TAX))
    unknown('A04', 'Hộ kinh doanh chưa nộp tờ khai thuế nên doanh thu thực tế chưa được xác minh', 'Bổ sung tờ khai thuế theo doanh thu thực tế sau 01/01/2026.')
  else pass('A04', `Doanh thu ${vndShort(v.revenue)} ≥ ${vndShort(p.minRevenueVnd)}`)

  // A05 industry
  if (p.industries === 'all') na('A05', 'Áp dụng mọi ngành')
  else if (!p.industries.includes(s.ic)) fail('A05', 'Sản phẩm không áp dụng cho ngành này', 'Chọn sản phẩm cho ngành phù hợp.')
  else pass('A05', 'Ngành nằm trong danh sách áp dụng')

  // A06 linkage
  if (p.id === 'P-VPB-OD-HDDT') {
    if (s.einv !== 1) fail('A06', 'Cần sử dụng hoá đơn điện tử', 'Đăng ký và phát hành hoá đơn điện tử để liên kết dòng tiền.')
    else pass('A06', 'Đang dùng hoá đơn điện tử')
  } else if (p.id === 'P-VPB-LIMIT') {
    if (s.bank !== 'VPBank') fail('A06', 'Ngân hàng chính không phải VPBank', 'Chuyển dòng tiền chính về VPBank hoặc dùng hạn mức tại ngân hàng hiện hữu.')
    else pass('A06', 'VPBank là ngân hàng chính')
  } else na('A06', 'Không có điều kiện liên kết')

  // A07 SCF
  if (!p.requiresScf) na('A07', 'Không yêu cầu chương trình tài trợ chuỗi')
  else if (s.chain !== 1) fail('A07', 'Bên mua chưa mở chương trình tài trợ chuỗi cung ứng', 'Đề nghị bên mua tham gia chương trình SCF; hoặc dùng bao thanh toán/tài trợ đơn hàng.')
  else pass('A07', 'Bên mua có chương trình SCF')

  // A08 collateral
  const t = s.col
  if (p.collateral === 'khong' || p.collateral === 'tuy_chon') na('A08', 'Không bắt buộc tài sản bảo đảm')
  else if (p.collateral === 'cung') {
    if (HARD.includes(t)) pass('A08', 'Có tài sản bảo đảm cứng')
    else fail('A08', 'Cần bất động sản, máy móc hoặc sổ tiết kiệm làm tài sản bảo đảm', 'Bổ sung tài sản bảo đảm cứng hoặc chọn sản phẩm tín chấp/theo công nợ.')
  } else if (p.collateral === 'hang_ton') {
    if (HARD.includes(t) || t === 'hang_ton') pass('A08', 'Có hàng tồn kho hoặc tài sản bảo đảm')
    else fail('A08', 'Cần hàng tồn kho hoặc tài sản bảo đảm', 'Bổ sung danh sách hàng tồn kho được chứng nhận hoặc tài sản bảo đảm.')
  } else if (t === 'dat_nong_nghiep' || t === 'kho_nong_san') pass('A08', 'Có tài sản nông nghiệp')
  else fail('A08', 'Cần đất nông nghiệp hoặc kho nông sản', 'Bổ sung tài sản nông nghiệp có giấy tờ pháp lý.')

  // A09 funding source
  const src = sourceValue(v, p)
  if (src === 0) {
    const m = missingSourceText(p)
    fail('A09', m.reason, m.fix)
  } else if (p.source === 'don_hang' && !v.ocrVerified)
    unknown('A09', 'Hợp đồng chưa được OCR xác minh và RM xác nhận (Tier B)', 'Tải hợp đồng đã ký, chạy OCR trong vùng cách ly và để RM xác nhận.')
  else pass('A09', src === Infinity ? 'Nguồn tài trợ không giới hạn theo tài sản' : `Nguồn được xác minh ${vndShort(src)}`)

  // A10 P-VPB-REV
  if (p.id !== 'P-VPB-REV') na('A10', 'Chỉ áp dụng cho P-VPB-REV')
  else if (HARD.includes(t) || t === 'hang_ton' || (s.cic === 1 && v.revenue >= 20e9))
    pass('A10', 'Có tài sản/hàng tồn hoặc (CIC 1 và doanh thu ≥ 20 tỷ)')
  else fail('A10', 'Vay tín chấp cần CIC nhóm 1 và doanh thu từ 20 tỷ, hoặc có tài sản, hàng tồn', 'Bổ sung tài sản bảo đảm/hàng tồn hoặc nâng nhóm CIC và doanh thu.')

  return out
}

export function overallState(rules: readonly RuleResult[]): 'PASS' | 'FAIL' | 'UNKNOWN' {
  if (rules.some((r) => r.state === 'FAIL')) return 'FAIL'
  if (rules.some((r) => r.state === 'UNKNOWN')) return 'UNKNOWN'
  return 'PASS'
}

export function registerRuleFacts(store: FactStore, rules: readonly RuleResult[]): void {
  for (const r of rules) {
    if (r.state === 'FAIL' || r.state === 'UNKNOWN') {
      store.put(r.factId, r.state, 'text', `${r.rule} ${r.title}: ${r.reason}`, 'Tier A')
    }
  }
}
