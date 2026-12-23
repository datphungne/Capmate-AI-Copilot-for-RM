import type { AuditAction } from '@/data/audit'
import type { CaseState } from '@/store/caseStore'

export const AUDIT_ACTION_LABELS: Readonly<Record<AuditAction, string>> = {
  TRIAGE_SCAN: 'Quét phân loại 06:00',
  CASE_DETECTED: 'Phát hiện hồ sơ',
  CONSENT_GRANTED: 'Khách đồng ý dữ liệu',
  CONSENT_REVOKED: 'Khách ngừng chia sẻ',
  TOOL_CALL: 'Gọi công cụ dữ liệu',
  FORECAST_LOCKED: 'Chốt dự báo',
  RULES_EVALUATED: 'Kiểm tra điều kiện',
  QUESTIONS_SENT: 'Gửi câu hỏi làm rõ',
  DOC_UPLOADED: 'Khách tải chứng từ',
  OCR_EXTRACTED: 'Đọc chứng từ (OCR)',
  OCR_CONFIRMED: 'Xác nhận chứng từ',
  DRAFT_GENERATED: 'Soạn bản tư vấn',
  DRAFT_INVALIDATED: 'Huỷ bản nháp cũ',
  RM_EDIT: 'RM chỉnh bản nháp',
  WORDING_BLOCKED: 'Chặn cụm từ cấm',
  RISK_FLAG_TICKED: 'Xác nhận điểm lưu ý',
  STATE_CHANGE: 'Đổi trạng thái',
  PACK_EXPORTED: 'Xuất bộ hồ sơ',
  RELEASED: 'Gửi khuyến nghị cho khách',
  RETURNED: 'Trả lại hồ sơ',
  WHAT_IF_RUN: 'Thử tình huống',
  CASE_CREATED: 'Tạo hồ sơ nhập tay',
  CASE_DELETED: 'Xoá hồ sơ nhập tay',
  CASE_ASSIGNED: 'Phân công hồ sơ',
  NOTE_ADDED: 'Thêm ghi chú',
  ADVICE_REQUESTED: 'Khách nhờ tư vấn',
  CUSTOMER_CHAT: 'Khách hỏi trợ lý CapMate',
  RM_CHAT: 'RM hỏi trợ lý CapMate',
}

/** Tab of the case workspace that fits the next step of each state. */
export const NEXT_TAB: Readonly<Record<CaseState, { tab: string; label: string }>> = {
  DETECTED: { tab: 'diagnosis', label: 'Xem tình hình' },
  INVESTIGATING: { tab: 'diagnosis', label: 'Xem tình hình' },
  WAITING_FOR_CUSTOMER: { tab: 'diagnosis', label: 'Xem câu hỏi' },
  EVALUATING: { tab: 'evaluate', label: 'So sánh phương án' },
  PENDING_RM_REVIEW: { tab: 'approval', label: 'Xem và gửi' },
  APPROVED: { tab: 'approval', label: 'Gửi cho khách' },
  RELEASED: { tab: 'recommend', label: 'Xem tư vấn đã gửi' },
  RETURNED: { tab: 'recommend', label: 'Chỉnh tư vấn' },
  CLOSED: { tab: 'diagnosis', label: 'Xem hồ sơ' },
  REVOKED: { tab: 'diagnosis', label: 'Xem trạng thái' },
}
