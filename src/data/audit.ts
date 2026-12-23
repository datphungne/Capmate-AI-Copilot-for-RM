/**
 * WORM (write-once, read-many) audit log. Entries are append-only, hash-chained and PII-masked.
 * Business identifiers appear only as tokens (BIZ_xxxx) and case ids; no names, tax IDs, accounts or phones.
 */

export type AuditAction =
  | 'TRIAGE_SCAN'
  | 'CASE_DETECTED'
  | 'CONSENT_GRANTED'
  | 'CONSENT_REVOKED'
  | 'TOOL_CALL'
  | 'FORECAST_LOCKED'
  | 'RULES_EVALUATED'
  | 'QUESTIONS_SENT'
  | 'DOC_UPLOADED'
  | 'OCR_EXTRACTED'
  | 'OCR_CONFIRMED'
  | 'DRAFT_GENERATED'
  | 'DRAFT_INVALIDATED'
  | 'RM_EDIT'
  | 'WORDING_BLOCKED'
  | 'RISK_FLAG_TICKED'
  | 'STATE_CHANGE'
  | 'PACK_EXPORTED'
  | 'RELEASED'
  | 'RETURNED'
  | 'WHAT_IF_RUN'
  | 'CASE_CREATED'
  | 'CASE_DELETED'
  | 'CASE_ASSIGNED'
  | 'NOTE_ADDED'
  | 'ADVICE_REQUESTED'
  | 'CUSTOMER_CHAT'
  | 'RM_CHAT'

export type AuditActorKind = 'system' | 'agent' | 'rm' | 'customer' | 'credit'

export interface AuditEntry {
  seq: number
  /** ISO 8601 with +07:00 offset */
  ts: string
  actor: string
  actorKind: AuditActorKind
  action: AuditAction
  caseId: string | null
  businessToken: string | null
  /** PII-masked human readable detail (Vietnamese) */
  detail: string
  traceId: string
  snapshotVersion: string
  consentVersion: string | null
  prevHash: string
  hash: string
}

export type AuditDraft = Omit<AuditEntry, 'seq' | 'prevHash' | 'hash'>

export const GENESIS_HASH = '00000000'
export const SNAPSHOT_VERSION = 'snap-2026-12-03'

/** FNV-1a 32-bit, hex. Deterministic stand-in for the production SHA-256 chain. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

function digest(seq: number, prevHash: string, d: AuditDraft): string {
  return fnv1a([seq, prevHash, d.ts, d.actor, d.action, d.caseId ?? '', d.detail, d.traceId].join('|'))
}

/** Append one entry to a log and return the new log (the input array is not mutated). */
export function appendEntry(log: readonly AuditEntry[], draft: AuditDraft): AuditEntry[] {
  const prev = log[log.length - 1]
  const seq = (prev?.seq ?? 0) + 1
  const prevHash = prev?.hash ?? GENESIS_HASH
  return [...log, { ...draft, seq, prevHash, hash: digest(seq, prevHash, draft) }]
}

/** Verify the hash chain; returns the first broken seq or null when intact. */
export function verifyChain(log: readonly AuditEntry[]): number | null {
  let prev = GENESIS_HASH
  for (const e of log) {
    const { seq, prevHash, hash, ...rest } = e
    if (prevHash !== prev || hash !== digest(seq, prevHash, rest)) return seq
    prev = hash
  }
  return null
}

const SCHED = 'system:scheduler-0600'
const ORCH = 'agent:orchestrator'
const RM = 'rm:RM_0412'


function d(
  time: string,
  actor: string,
  actorKind: AuditActorKind,
  action: AuditAction,
  caseId: string | null,
  token: string | null,
  detail: string,
  trace: string,
  consent: string | null = 'consent-v1',
): AuditDraft {
  return {
    ts: `2026-12-03T${time}+07:00`,
    actor,
    actorKind,
    action,
    caseId,
    businessToken: token,
    detail,
    traceId: trace,
    snapshotVersion: SNAPSHOT_VERSION,
    consentVersion: consent,
  }
}

const SEED: readonly AuditDraft[] = [
  d('06:00:02', SCHED, 'system', 'TRIAGE_SCAN', null, null, 'Phạm vi 374 hồ sơ (350 VPBank, 24 thị trường RM đã nhận); bỏ qua 4 khách chưa đồng ý, quét 370; 349 hồ sơ có số dư âm; 13 hồ sơ CIC 3-5/quá hạn chuyển NON_CREDIT_ONLY / LOW_PRIORITY', 'tr-0001', null),
  d('06:00:41', SCHED, 'system', 'CASE_DETECTED', 'SME0001', 'BIZ_7F3A', 'T01 Thiếu hụt thực tế; ưu tiên P2; khóa chống trùng SME0001:T01:2026-12-03', 'tr-0002'),
  d('06:00:42', SCHED, 'system', 'CASE_DETECTED', 'SME0009', 'BIZ_2C91', 'T01 và T03; ưu tiên P1 (khoản phải trả ≤ 7 ngày); khóa chống trùng SME0009:T01:2026-12-03', 'tr-0003'),
  d('06:00:43', SCHED, 'system', 'CASE_DETECTED', 'SME1091', 'BIZ_9D40', 'T01, T03 và T06 (xung đột công nợ); ưu tiên P2', 'tr-0004'),
  d('06:00:44', SCHED, 'system', 'CASE_DETECTED', 'SME0007', 'BIZ_4E17', 'T01 và T05 (khoá P08); ưu tiên P2', 'tr-0005'),
  d('08:12:09', 'customer:BIZ_7F3A', 'customer', 'CONSENT_GRANTED', 'SME0001', 'BIZ_7F3A', 'Đồng ý 3 phạm vi: bank_statements, e_invoices, cic (consent-v1)', 'tr-0101'),
  d('08:14:30', ORCH, 'agent', 'TOOL_CALL', 'SME0001', 'BIZ_7F3A', 'Gọi công cụ lấy sao kê và hoá đơn điện tử (6 cuộc gọi, 14 giây); định danh đã mã hoá trước khi vào LLM', 'tr-0101'),
  d('08:14:52', ORCH, 'agent', 'FORECAST_LOCKED', 'SME0001', 'BIZ_7F3A', 'Khoá dự báo 26 tuần: B(0) 1.539.342.000; min B(k) -3.044.578.000 tuần 4; N 3.828.243.000 ₫', 'tr-0101'),
  d('08:15:03', ORCH, 'agent', 'RULES_EVALUATED', 'SME0001', 'BIZ_7F3A', 'Đánh giá A01-A10 cho 14 sản phẩm thị trường: 5 đạt, 9 bị chặn (A05/A07/A08/A09)', 'tr-0101'),
  d('08:21:44', 'customer:BIZ_7F3A', 'customer', 'DOC_UPLOADED', 'SME0001', 'BIZ_7F3A', 'Tải lên hợp đồng DH-SME0001-01 (tệp PDF, mã nguồn OCR-DH-SME0001-01)', 'tr-0102'),
  d('08:21:58', ORCH, 'agent', 'OCR_EXTRACTED', 'SME0001', 'BIZ_7F3A', 'OCR trong vùng untrusted_document_content: giá trị 6.635.058.000 ₫, ngày thu 08/03/2027', 'tr-0102'),
  d('09:03:17', RM, 'rm', 'OCR_CONFIRMED', 'SME0001', 'BIZ_7F3A', 'RM xác nhận 5 trường OCR; hồ sơ Tier B; E từ 5/6 lên 6/6', 'tr-0103'),
  d('09:03:40', ORCH, 'agent', 'DRAFT_GENERATED', 'SME0001', 'BIZ_7F3A', 'Tạo bản nháp tư vấn 9 phần (41 số liệu, 41 fact_id hợp lệ); chế độ Standard 40/25/20/15', 'tr-0103'),
  d('09:20:11', RM, 'rm', 'WHAT_IF_RUN', 'SME0001', 'BIZ_7F3A', 'Mô phỏng slack -10 ngày: P-TCB-OD 78,54 vượt P-VPB-REV 60,20; P-BIDV-PO 48,35 (trễ P06); nhãn mô phỏng', 'tr-0104'),
  d('09:41:06', RM, 'rm', 'WORDING_BLOCKED', 'SME0001', 'BIZ_7F3A', 'Chặn cụm từ bị cấm trong chỉnh sửa của RM; thay bằng lời nhắc tư vấn', 'tr-0105'),
  d('09:42:15', RM, 'rm', 'RM_EDIT', 'SME0001', 'BIZ_7F3A', 'RM chỉnh sửa phần tiêu đề; tỷ lệ chỉnh sửa 6% (chỉ số giám sát không trừng phạt)', 'tr-0105'),
  d('09:42:40', ORCH, 'agent', 'STATE_CHANGE', 'SME0001', 'BIZ_7F3A', 'EVALUATING → PENDING_RM_REVIEW (chờ RM xác nhận điểm lưu ý)', 'tr-0105'),
  d('10:30:21', 'customer:BIZ_9D40', 'customer', 'CONSENT_GRANTED', 'SME1091', 'BIZ_9D40', 'Đồng ý 3 phạm vi (consent-v1)', 'tr-0201'),
  d('10:31:05', ORCH, 'agent', 'QUESTIONS_SENT', 'SME1091', 'BIZ_9D40', 'Gửi 3 câu hỏi làm rõ (xung đột công nợ 5,519 tỷ xác nhận và 25,159 tỷ đang mở); khoá bảo thủ nếu không trả lời', 'tr-0201'),
  d('10:31:06', ORCH, 'agent', 'STATE_CHANGE', 'SME1091', 'BIZ_9D40', 'INVESTIGATING → WAITING_FOR_CUSTOMER', 'tr-0201'),
  d('11:02:14', 'customer:BIZ_A0D7', 'customer', 'CONSENT_REVOKED', 'SME0412', 'BIZ_A0D7', 'Thu hồi đồng ý phạm vi cic; dừng ngay công cụ đang chạy; vô hiệu hoá 1 bản nháp chưa duyệt', 'tr-0301'),
  d('11:02:15', ORCH, 'agent', 'DRAFT_INVALIDATED', 'SME0412', 'BIZ_A0D7', 'Bản nháp chưa phát hành bị vô hiệu hoá do thu hồi đồng ý (fail-closed)', 'tr-0301', null),
  d('11:02:15', ORCH, 'agent', 'STATE_CHANGE', 'SME0412', 'BIZ_A0D7', 'EVALUATING → REVOKED', 'tr-0301', null),
  d('13:15:40', ORCH, 'agent', 'QUESTIONS_SENT', 'SME0009', 'BIZ_2C91', 'Gửi 3 câu hỏi làm rõ (hàng tồn kho 15,16 tỷ Tier C, 11,838 tỷ công nợ chưa xác nhận, 2 giấy tờ thiếu); mặc định CONDITIONAL nếu không trả lời', 'tr-0401'),
  d('13:15:41', ORCH, 'agent', 'STATE_CHANGE', 'SME0009', 'BIZ_2C91', 'INVESTIGATING → WAITING_FOR_CUSTOMER', 'tr-0401'),
  d('14:02:30', ORCH, 'agent', 'DRAFT_GENERATED', 'SME0007', 'BIZ_4E17', 'Khoá P08 DO_NOT_BORROW: 0 đề xuất tín dụng; bản nháp 3 đòn bẩy phi tín dụng', 'tr-0501'),
  d('14:02:31', ORCH, 'agent', 'STATE_CHANGE', 'SME0007', 'BIZ_4E17', 'EVALUATING → PENDING_RM_REVIEW', 'tr-0501'),
]

/** Seed log with a valid hash chain (all PII masked). */
export function seedAuditLog(): AuditEntry[] {
  return SEED.reduce<AuditEntry[]>((log, draft) => appendEntry(log, draft), [])
}
