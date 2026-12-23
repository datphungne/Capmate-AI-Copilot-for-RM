import { businessName } from '@/data/business-names'
import { isDemoCase } from '@/data/cases'
import type { Portfolio } from '@/data/types'
import { quickTriage } from '@/engine/analyze'
import { isConsentActive, type ConsentRecord } from '@/store/consentStore'
import type { Fact, PriorityCode, Triage } from '@/engine/types'
import { DEMO_ACCOUNTS, ROLES } from '@/data/roles'
import type { CaseRecord, CaseState, IntakeCase } from '@/store/caseStore'

/** Intakes created from the 06:00 queue carry this marker in their note, followed by the SME id. */
export const QUEUE_SOURCE_PREFIX = 'Từ hàng đợi 06:00: '

export function queueSourceNote(smeId: string): string {
  return `${QUEUE_SOURCE_PREFIX}${smeId}`
}

export function queueSourceOf(intake: IntakeCase): string | null {
  return intake.note.startsWith(QUEUE_SOURCE_PREFIX) ? intake.note.slice(QUEUE_SOURCE_PREFIX.length).trim() : null
}

/** Map SME id -> pipeline case id, for demo cases and intakes created from the queue. */
export function pipelineIndex(byCase: Readonly<Record<string, unknown>>, intakes: Readonly<Record<string, IntakeCase>>): Map<string, string> {
  const out = new Map<string, string>()
  for (const id of Object.keys(byCase)) if (isDemoCase(id)) out.set(id, id)
  for (const it of Object.values(intakes)) {
    const src = queueSourceOf(it)
    if (src) out.set(src, it.caseId)
  }
  return out
}

export function tokenOfCase(caseId: string, intakes: Readonly<Record<string, IntakeCase>>): string {
  return intakes[caseId]?.businessToken ?? businessName(caseId)
}

/** Internal staff that a case can be assigned to. */
export const INTERNAL_ASSIGNEES: string[] = []

export function hydrateInternalAssignees(): void {
  INTERNAL_ASSIGNEES.splice(0, INTERNAL_ASSIGNEES.length, ...ROLES.filter((r) => r === 'rm' || r === 'credit' || r === 'risk').map((r) => DEMO_ACCOUNTS[r].name))
}

/** Snapshot date of the demo data; all "days left" figures are relative to it. */
export const SNAPSHOT_DATE = '2026-12-03'

/** Whole days from the snapshot date to an ISO date. Negative = overdue. */
export function daysUntil(iso: string, from: string = SNAPSHOT_DATE): number {
  const t = Date.parse(`${iso}T00:00:00Z`)
  const f = Date.parse(`${from}T00:00:00Z`)
  if (Number.isNaN(t) || Number.isNaN(f)) return 0
  return Math.round((t - f) / 86_400_000)
}

/** ISO date `days` after the snapshot date. */
export function addDaysIso(days: number, from: string = SNAPSHOT_DATE): string {
  return new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

export interface PipelineColumn {
  id: string
  title: string
  states: readonly CaseState[]
}

export const BOARD_COLUMNS: readonly PipelineColumn[] = [
  { id: 'DETECTED', title: 'Mới phát hiện', states: ['DETECTED'] },
  { id: 'INVESTIGATING', title: 'Đang tìm hiểu', states: ['INVESTIGATING'] },
  { id: 'WAITING_FOR_CUSTOMER', title: 'Chờ khách bổ sung', states: ['WAITING_FOR_CUSTOMER'] },
  { id: 'EVALUATING', title: 'Đang so sánh', states: ['EVALUATING'] },
  { id: 'PENDING_RM_REVIEW', title: 'Chờ RM duyệt', states: ['PENDING_RM_REVIEW'] },
  { id: 'RELEASED', title: 'Đã gửi khách', states: ['APPROVED', 'RELEASED'] },
]

export const CLOSED_COLUMN: PipelineColumn = { id: 'CLOSED', title: 'Trả lại / Đóng / Dừng', states: ['RETURNED', 'CLOSED', 'REVOKED'] }

export interface PipelineCardData {
  caseId: string
  token: string
  state: CaseState
  priority: PriorityCode | null
  route: Triage['route']
  /** null when the client has no active consent: nothing is computed (H1) */
  need: number | null
  needFact: Fact | null
  due: string | null
  assignee: string | null
  notesCount: number
  isIntake: boolean
  /** industry label for intakes, segment for demo cases */
  subtitle: string
  record: CaseRecord
}

function priorityFromDue(due: string): PriorityCode {
  const d = daysUntil(due)
  return d <= 7 ? 'P1' : d <= 14 ? 'P2' : 'P3'
}

/** Cards for every case in the store. Demo cases are scored from the snapshot, intakes from the entered fields. */
export function buildCards(
  byCase: Readonly<Record<string, CaseRecord>>,
  intakes: Readonly<Record<string, IntakeCase>>,
  portfolio: Portfolio | null,
  consents: Readonly<Record<string, ConsentRecord>>,
): PipelineCardData[] {
  const out: PipelineCardData[] = []
  for (const record of Object.values(byCase)) {
    const intake = intakes[record.caseId]
    if (intake) {
      out.push({
        caseId: record.caseId,
        token: intake.businessToken,
        state: record.state,
        priority: priorityFromDue(intake.dueDate),
        route: 'ADVISORY',
        need: intake.needEstimateVnd,
        needFact: { id: `F-${record.caseId}-NEED`, value: intake.needEstimateVnd, unit: 'VND', label: 'Nhu cầu vốn ước tính do RM nhập', source: 'Tier C', formula: 'RM nhập khi tạo hồ sơ' },
        due: intake.dueDate,
        assignee: record.assignee,
        notesCount: record.notes.length,
        isIntake: true,
        subtitle: `${intake.industry} · ${intake.segment === 'hkd' ? 'Hộ kinh doanh' : 'SME'}`,
        record,
      })
      continue
    }
    const sme = portfolio?.smes.find((x) => x.id === record.caseId)
    if (!sme) continue
    const scan = isConsentActive(consents[sme.id]) ? quickTriage(sme) : null
    out.push({
      caseId: record.caseId,
      token: businessName(record.caseId),
      state: record.state,
      priority: scan?.triage.priority ?? null,
      route: scan?.triage.route ?? 'ADVISORY',
      need: scan?.forecast.N ?? null,
      needFact: scan ? { id: scan.forecast.factIds.N, value: scan.forecast.N, unit: 'VND', label: 'Số vốn cần', source: 'Tier A', formula: 'N = max(0, S − min B(k))' } : null,
      due: scan?.forecast.criticalDate ?? null,
      assignee: record.assignee,
      notesCount: record.notes.length,
      isIntake: false,
      subtitle: `${sme.in}${sme.hkd === 1 ? ' · Hộ kinh doanh' : ''}`,
      record,
    })
  }
  return out
}
