/** Wording of the signed advice on the customer's own screen: no scores, product codes or fact ids. */
import type { CaseAnalysis } from './analyze'
import type { Decision } from './types'

const FACT_REF = /[ \t]*\[F-[^\]\s]+\]/g

/** "4,03 tỷ [F-SME1091-N] trước" -> "4,03 tỷ trước". The RM keeps the ids; the client reads the figures only. */
export function stripFactRefs(text: string): string {
  return text.replace(FACT_REF, '')
}

const CLIENT_REASON: Readonly<Record<Decision, string>> = {
  NO_ACTION: 'Tiền đủ dùng trong 26 tuần tới, bạn chưa cần thêm vốn.',
  DO_NOT_BORROW: 'Chi phí đang cao hơn lãi gộp, vay thêm lúc này chỉ để bù lỗ. Nên tăng lãi và thu tiền khách nợ trước.',
  BORROW: 'Trong các cách đã so sánh, đây là cách hợp nhất với tình hình của bạn. Ngân hàng vẫn sẽ thẩm định hồ sơ trước khi quyết định.',
  BUFFER_ONLY: 'Tiền không âm nhưng có lúc xuống dưới mức an toàn. Bạn nên dùng hạn mức đang có để bù.',
  COMBINED: 'Một cách thì chưa đủ, nên chuyên viên gợi ý kết hợp các cách ở trên.',
  CONDITIONAL: 'Đã có cách phù hợp, nhưng bạn cần gửi thêm giấy tờ hoặc trả lời thêm câu hỏi của chuyên viên.',
  NON_CREDIT: 'Lúc này nên xử lý các khoản nợ cũ và dòng tiền trước, chưa nên vay thêm.',
  INSUFFICIENT_DATA: 'Chưa đủ dữ liệu để kiểm tra điều kiện vay. Gửi thêm giấy tờ là chuyên viên xem lại được.',
  NO_FEASIBLE_PLAN: 'Hiện chưa có sản phẩm vay nào bạn đủ điều kiện.',
}

export function clientReason(a: Pick<CaseAnalysis, 'decision'>): string {
  return CLIENT_REASON[a.decision]
}
