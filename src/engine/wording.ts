/**
 * H4 wording guardrail (NFR-03): customer-facing and RM-edited text must never imply approval.
 * Applies to AI drafts and RM edits alike.
 */
export const ADVISORY_NOTICE_TEXT = 'Advisory output only - not a credit approval decision'

/** Blocked English phrases (BRD H4). Matching is case-insensitive. */
export const BLOCKED_PHRASES_EN: readonly string[] = ['approved', 'pre-approved', 'guaranteed loan', 'committed disbursement']

/** Vietnamese equivalents of the blocked phrases. */
export const BLOCKED_PHRASES_VI: readonly string[] = [
  'đã phê duyệt',
  'được phê duyệt',
  'đã được duyệt',
  'duyệt trước',
  'phê duyệt sơ bộ',
  'khoản vay được đảm bảo',
  'bảo đảm khoản vay',
  'cam kết giải ngân',
]

interface Rule {
  re: RegExp
  replacement: string
  label: string
}

/** Longest patterns first so "pre-approved" is not half-replaced by the "approved" rule. */
const RULES: readonly Rule[] = [
  { re: /pre[-\s]?approved/gi, replacement: 'đề xuất sơ bộ (chưa được thẩm định)', label: 'pre-approved' },
  { re: /guaranteed\s+loan/gi, replacement: 'khoản vay đề xuất (không bảo đảm)', label: 'guaranteed loan' },
  { re: /committed\s+disbursement/gi, replacement: 'giải ngân dự kiến (chưa cam kết)', label: 'committed disbursement' },
  { re: /(?<![\p{L}-])approved(?![\p{L}])/giu, replacement: 'đã được RM xem xét (không phải quyết định tín dụng)', label: 'approved' },
  { re: /phê duyệt sơ bộ/gi, replacement: 'đề xuất sơ bộ', label: 'phê duyệt sơ bộ' },
  { re: /(đã|được) phê duyệt/gi, replacement: 'đã được RM xem xét', label: 'đã phê duyệt' },
  { re: /đã được duyệt/gi, replacement: 'đã được RM xem xét', label: 'đã được duyệt' },
  { re: /duyệt trước/gi, replacement: 'đề xuất sơ bộ', label: 'duyệt trước' },
  { re: /khoản vay được đảm bảo/gi, replacement: 'khoản vay đề xuất (không bảo đảm)', label: 'khoản vay được đảm bảo' },
  { re: /bảo đảm khoản vay/gi, replacement: 'đề xuất khoản vay (không bảo đảm)', label: 'bảo đảm khoản vay' },
  { re: /cam kết giải ngân/gi, replacement: 'giải ngân dự kiến (chưa cam kết)', label: 'cam kết giải ngân' },
]

function fresh(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags)
}

/** Blocked phrases found in `text` (labels, de-duplicated). */
export function findBlockedPhrases(text: string): string[] {
  const found: string[] = []
  for (const r of RULES) if (fresh(r.re).test(text) && !found.includes(r.label)) found.push(r.label)
  return found
}

export function containsBlockedPhrase(text: string): boolean {
  return findBlockedPhrases(text).length > 0
}

/** Replace every blocked phrase with a neutral advisory wording. Idempotent. */
export function sanitizeWording(text: string): string {
  let out = text
  for (const r of RULES) out = out.replace(fresh(r.re), r.replacement)
  return out
}

export function hasAdvisoryNotice(text: string): boolean {
  return text.includes(ADVISORY_NOTICE_TEXT)
}

/** Stamp the mandatory no-approval notice when missing. */
export function ensureAdvisoryNotice(text: string): string {
  return hasAdvisoryNotice(text) ? text : `${text.trimEnd()}\n\n${ADVISORY_NOTICE_TEXT}.`
}
