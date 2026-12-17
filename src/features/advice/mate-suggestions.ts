import type { CaseAnalysis } from '@/engine'
import { toVnd } from '@/engine/units'
import { formatVnd } from '@/lib/format'

/**
 * "Mate" talking points: what else the RM can offer, including when the client needs no loan.
 * Built only from the client's own figures (BRD principle 4: numbers from code); no rates or promises are invented.
 * BRD principle 1 (customer interest first): a no-loan answer is still a conversation, not a dead end.
 */
export type SuggestionKind = 'grow' | 'protect' | 'collect' | 'operate' | 'improve' | 'supplier' | 'owner'

export interface MateSuggestion {
  id: string
  kind: SuggestionKind
  /** short headline in the RM's voice, friendly to the client */
  title: string
  /** one sentence with the client's own number */
  why: string
  /** what the RM can offer or talk about */
  offer: string
}

export const KIND_LABEL: Readonly<Record<SuggestionKind, string>> = {
  grow: 'Sinh lời',
  protect: 'Dự phòng',
  collect: 'Thu tiền',
  operate: 'Vận hành',
  improve: 'Cải thiện lãi',
  supplier: 'Nhà cung cấp',
  owner: 'Vốn chủ',
}

const money = (n: number) => formatVnd(n, { compact: true })

/** Works on a full analysis or on the 06:00 quick-triage result (no decision label there). */
export type MateInput = Pick<CaseAnalysis, 'sme' | 'forecast' | 'p08'>

export function mateSuggestions(a: MateInput, limit = 4): readonly MateSuggestion[] {
  const { sme, forecast: f, p08 } = a
  const out: MateSuggestion[] = []
  const vpbank = sme.sc === 'v'

  if (p08.triggered) {
    out.push({
      id: 'improve-margin',
      kind: 'improve',
      title: 'Cùng khách tìm cách nâng lãi trước khi vay',
      why: `Mỗi 100 đồng bán ra đang tốn ${Math.round(sme.oxr * 100)} đồng chi phí, trong khi lãi gộp chỉ ${Math.round(sme.gm * 100)} đồng.`,
      offer: 'Rà biểu giá, chi phí chung và công nợ quá hạn; hẹn xem lại khả năng vay khi biên lãi đã cải thiện.',
    })
  }

  const idle = f.minB - f.S
  if (f.N <= 0 && idle > 0) {
    out.push({
      id: 'idle-cash',
      kind: 'grow',
      title: 'Cho tiền nhàn rỗi sinh lời',
      why: `Trong 26 tuần tới, khách luôn dư ít nhất ${money(idle)} trên mức an toàn.`,
      offer: vpbank ? 'Giới thiệu tiền gửi kỳ hạn ngắn hoặc tài khoản tự động sinh lời của VPBank cho phần dư này.' : 'Gợi ý gửi kỳ hạn ngắn phần tiền dư; nếu khách quan tâm, mời mở tài khoản sinh lời tại VPBank.',
    })
  }

  const freeLimit = toVnd(sme.limf)
  const bufferOnly = f.F === 0 && f.N > 0
  if (freeLimit > 0 && (f.N <= 0 || bufferOnly)) {
    out.push({
      id: 'keep-limit',
      kind: 'protect',
      title: f.N > 0 ? 'Dùng hạn mức sẵn có khi chạm mức an toàn' : 'Giữ hạn mức làm lưới an toàn',
      why: `Khách còn ${money(freeLimit)} hạn mức chưa dùng tại ${sme.bank}.`,
      offer: f.N > 0 ? `Chỉ cần rút khoảng ${money(Math.min(freeLimit, f.N))} khi cần, không phải mở khoản vay mới.` : 'Không cần vay thêm; nhắc khách hạn mức vẫn ở đó khi có đơn hàng lớn hoặc chậm thu.',
    })
  }

  const overdue = toVnd(sme.od.a)
  if (overdue > 0) {
    out.push({
      id: 'collect-overdue',
      kind: 'collect',
      title: 'Thu sớm công nợ quá hạn',
      why: `Còn ${money(overdue)} khách hàng của họ đã quá hạn chưa trả (${sme.od.n} khoản).`,
      offer: 'Giới thiệu dịch vụ thu hộ, mã QR thanh toán và nhắc nợ tự động để tiền về nhanh hơn.',
    })
  }

  const apSoon = sme.ap.filter((x) => x.st === 'chua_den_han')
  const apTotal = toVnd(apSoon.reduce((t, x) => t + x.a, 0))
  if (f.N > 0 && apSoon.length > 0 && apTotal > 0) {
    const first = [...apSoon].sort((x, y) => x.d.localeCompare(y.d))[0]
    out.push({
      id: 'supplier-extend',
      kind: 'supplier',
      title: 'Xin nhà cung cấp giãn hạn trả',
      why: `Khách sắp phải trả ${money(apTotal)} cho nhà cung cấp (${apSoon.length} khoản), khoản gần nhất ngày ${first ? first.d.split('-').reverse().join('/') : ''}.`,
      offer: 'Đề nghị lùi các khoản rơi vào tuần thiếu tiền thêm 2-3 tuần; dùng dự báo dòng tiền làm căn cứ khi nói chuyện với nhà cung cấp.',
    })
  }

  if (f.F > 0) {
    out.push({
      id: 'owner-capital',
      kind: 'owner',
      title: 'Hỏi chủ có thể góp thêm vốn không',
      why: `Phần thiếu thật là ${money(f.F)}; nếu chủ góp được một phần, khoản cần vay nhỏ đi tương ứng.`,
      offer: 'Thử ngay ở tab "Thử tình huống" để khách thấy góp bao nhiêu thì đủ, trước khi tính tới vay.',
    })
  }

  if (sme.hv) {
    out.push({
      id: 'season',
      kind: 'operate',
      title: 'Lên kế hoạch tiền cho mùa vụ',
      why: `Khách có nguồn thu mùa vụ dự kiến ngày ${sme.hv.split('-').reverse().join('/')}.`,
      offer: 'Cùng khách lập lịch chi trước vụ và phần tiền để dành sau vụ.',
    })
  }

  return out.slice(0, limit)
}
