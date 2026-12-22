import type { Sme } from '@/data/types'
import { DOC_CIC_AUTH, DOC_STATEMENT, DOC_TAX } from '@/engine/view'

/**
 * "Ngân hàng đã có gì / khách cần nộp gì" — a per-client document map built on the
 * Thông tư 39 five-pillar split (BRD 3.3). Tier A sources are fetched by the bank and are
 * never asked of the customer again; the customer only supplies what the bank cannot reach.
 *
 * Presentation layer only: it does not change the engine's evidence score.
 */

/** Where an item comes from, from the customer's point of view. */
export type DocSource =
  /** VPBank already holds it (existing client) */
  | 'bank_has'
  /** the bank looks it up itself once the client consents (registry, CIC, e-invoices) */
  | 'bank_fetch'
  /** the client already sent it */
  | 'client_done'
  /** the client still needs to send it */
  | 'client_todo'
  /** a one-tap e-signature inside the app, no paper */
  | 'client_sign'

export interface DocItem {
  key: string
  label: string
  source: DocSource
  /** plain-language reason or shortcut shown under the label */
  hint: string
  /** true when the engine still lists this document as missing but the bank can get it itself */
  rescued?: boolean
}

export interface DocPillar {
  id: 1 | 2 | 3 | 4 | 5
  name: string
  /** what this pillar answers, in customer words */
  question: string
  items: readonly DocItem[]
}

export interface DocMap {
  existing: boolean
  pillars: readonly DocPillar[]
  /** counts across every pillar */
  bankCount: number
  clientTodo: readonly DocItem[]
  clientDone: number
  /** documents the engine flags as missing that the bank can fetch itself */
  rescued: readonly DocItem[]
}

const REG_PREFIX = 'Giấy chứng nhận đăng ký'
const FIN_PREFIX = 'Báo cáo tài chính'

export function isExistingClient(sme: Pick<Sme, 'sc' | 'bank'>): boolean {
  return sme.sc === 'v' || /vpbank/i.test(sme.bank)
}

function has(sme: Sme, test: (label: string) => boolean): 0 | 1 | null {
  const d = sme.docs.find((x) => test(x[0]))
  return d ? d[1] : null
}

/** Build the map. `consentOk` = all three data-sharing scopes are active. */
export interface DocMapOptions {
  /** signed order was read by OCR and confirmed by the RM */
  ocrVerified?: boolean
  /** inventory list certified by the RM */
  stockCertified?: boolean
}

export function buildDocMap(sme: Sme, consentOk: boolean, opts: DocMapOptions = {}): DocMap {
  const existing = isExistingClient(sme)
  const fetchWord = consentOk ? 'Ngân hàng đã tự lấy' : 'Ngân hàng tự lấy khi bạn bật chia sẻ'
  const fetch = (key: string, label: string, hint = fetchWord): DocItem => ({ key, label, source: 'bank_fetch', hint })
  const held = (key: string, label: string, hint: string): DocItem => ({ key, label, source: 'bank_has', hint })
  const client = (key: string, label: string, done: boolean, hint: string): DocItem => ({ key, label, source: done ? 'client_done' : 'client_todo', hint })

  const reg = has(sme, (l) => l.startsWith(REG_PREFIX))
  const cic = has(sme, (l) => l === DOC_CIC_AUTH)
  const tax = has(sme, (l) => l === DOC_TAX)
  const stmt = has(sme, (l) => l === DOC_STATEMENT)
  const fin = has(sme, (l) => l.startsWith(FIN_PREFIX))
  const regLabel = sme.hkd ? 'Giấy chứng nhận đăng ký hộ kinh doanh' : 'Giấy chứng nhận đăng ký doanh nghiệp'

  const legal: DocItem[] = [
    existing
      ? held('kyc', 'Thông tin định danh, KYC', 'VPBank đã có từ khi mở tài khoản, không hỏi lại')
      : client('kyc', 'Giấy tờ định danh người đại diện', false, 'Chụp CCCD 2 mặt bằng điện thoại'),
    {
      key: 'reg',
      label: regLabel,
      source: 'bank_fetch',
      hint: 'Ngân hàng tự tra trên Cổng đăng ký kinh doanh quốc gia',
      rescued: reg === 0,
    },
    cic === 1
      ? client('cic', 'Ủy quyền tra cứu CIC', true, 'Đã ký')
      : { key: 'cic', label: 'Ủy quyền tra cứu CIC', source: 'client_sign', hint: 'Ký điện tử 1 chạm ngay trong ứng dụng' },
  ]

  const plan: DocItem[] = [
    fetch('plan', 'Kế hoạch dùng vốn 26 tuần', 'CapMate điền sẵn từ dự báo dòng tiền, bạn chỉ cần xem lại'),
    ...(sme.ap.length > 0 ? [fetch('ap', 'Lịch trả nhà cung cấp', 'Lấy từ sao kê và hoá đơn đầu vào, bạn xác nhận lại')] : []),
  ]

  const finance: DocItem[] = [
    existing
      ? held('stmt', 'Sao kê tài khoản 12 tháng', 'Tài khoản tại VPBank, không cần tải lên')
      : stmt === 1
        ? client('stmt', 'Sao kê tài khoản 12 tháng', true, 'Đã nhận')
        : { ...fetch('stmt', 'Sao kê tài khoản 12 tháng', 'Lấy qua kết nối chia sẻ dữ liệu, không cần tải file'), rescued: stmt === 0 && consentOk },
    ...(sme.einv ? [fetch('einv', 'Hoá đơn điện tử bán ra, mua vào')] : []),
    fetch('cicdata', 'Lịch sử tín dụng (CIC)', cic === 1 && consentOk ? 'Ngân hàng đã tự lấy' : 'Lấy sau khi bạn ký ủy quyền'),
    existing ? held('debt', 'Lịch nợ vay hiện tại', 'VPBank đã có') : fetch('debt', 'Lịch nợ vay hiện tại', 'Đọc từ CIC, bạn không cần liệt kê'),
    client('tax', 'Tờ khai thuế 12 tháng', tax === 1, tax === 1 ? 'Đã nhận' : 'Tải 1 file PDF từ trang thuế điện tử là đủ'),
    ...(sme.hkd ? [] : [client('fin', 'Báo cáo tài chính năm gần nhất', fin === 1, fin === 1 ? 'Đã nhận' : 'Bản kế toán gửi cơ quan thuế là được')]),
  ]

  const repay: DocItem[] = [
    ...(sme.einv ? [fetch('einv-ar', 'Hoá đơn đã xuất cho khách hàng', 'Chứng minh khoản tiền sắp thu, ngân hàng tự đối chiếu')] : []),
    ...(sme.so ? [client('po', 'Hợp đồng/đơn hàng đã ký', !!opts.ocrVerified, opts.ocrVerified ? 'Đã nhận, chuyên viên đã xác nhận số liệu' : 'Chụp ảnh là được, CapMate đọc giúp các con số')] : []),
    ...(sme.conf > 0 || sme.uc.a > 0 ? [client('arconf', 'Xác nhận công nợ của bên mua', sme.uc.a === 0, sme.uc.a > 0 ? 'Bên mua xác nhận thì khoản chưa chắc được tính vào' : 'Đã có')] : []),
    ...(sme.expv > 0 ? [client('export', 'Bộ chứng từ xuất khẩu', false, 'Vận đơn, hoá đơn thương mại')] : []),
  ]

  const collateral: DocItem[] =
    sme.col === 'khong'
      ? []
      : sme.col === 'hang_ton'
        ? [client('stock', 'Danh sách hàng tồn kho', !!opts.stockCertified, opts.stockCertified ? 'Chuyên viên đã chứng nhận' : 'Chuyên viên đối chiếu và chứng nhận cùng bạn')]
        : existing
          ? [held('col', 'Hồ sơ tài sản bảo đảm', 'Đang lưu tại VPBank, không cần nộp lại')]
          : [client('col', 'Giấy tờ sở hữu tài sản', false, 'Ngân hàng lo phần định giá')]

  const pillars: DocPillar[] = [
    { id: 1, name: 'Pháp lý', question: 'Bạn là ai', items: legal },
    { id: 2, name: 'Dùng vốn', question: 'Tiền dùng vào việc gì', items: plan },
    { id: 3, name: 'Tài chính', question: 'Kinh doanh ra sao', items: finance },
    { id: 4, name: 'Nguồn trả', question: 'Tiền trả từ đâu', items: repay },
    { id: 5, name: 'Tài sản', question: 'Có gì bảo đảm', items: collateral },
  ]

  const all = pillars.flatMap((p) => p.items)
  return {
    existing,
    pillars,
    bankCount: all.filter((i) => i.source === 'bank_has' || i.source === 'bank_fetch').length,
    clientTodo: all.filter((i) => i.source === 'client_todo' || i.source === 'client_sign'),
    clientDone: all.filter((i) => i.source === 'client_done').length,
    rescued: all.filter((i) => i.rescued),
  }
}
