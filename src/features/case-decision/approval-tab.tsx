import { cn } from '@/lib/utils'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BorderBeam } from '@/components/ui/magic'
import { AlertOctagon, Check, CheckCircle2, Circle, CornerUpLeft, Send, ShieldCheck, Sparkles } from 'lucide-react'
import { AdvisoryNotice } from '@/components/shared'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
  toast,
} from '@/components/ui'
import { buildDraft } from '@/data/draft'
import { BLOCKED_PHRASES_EN, BLOCKED_PHRASES_VI, containsBlockedPhrase, findBlockedPhrases, sanitizeWording } from '@/engine/wording'
import { useCase } from '@/features/case/case-context'
import { WhyDisabled } from '@/features/case/why-disabled'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuditStore } from '@/store/auditStore'
import { CASE_STATE_LABELS, LIFECYCLE_ORDER, RISK_FLAGS, useCaseStore, type CaseState } from '@/store/caseStore'
import { isConsentActive, isConsentRevoked, SCOPE_LABELS, CONSENT_SCOPES, useConsentStore } from '@/store/consentStore'
import { AdviceReport } from '@/features/cash-history/advice-report'
import { AUDIT_ACTION_LABELS } from '@/features/dashboard/labels'
import { renderWithChips, SectionTitle } from './decision-shared'

const BLOCKED_RE = new RegExp(
  `(${[...BLOCKED_PHRASES_EN, ...BLOCKED_PHRASES_VI, 'phê duyệt sơ bộ', 'pre approved']
    .sort((a, b) => b.length - a.length)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})`,
  'gi',
)

function highlight(text: string, key: string): ReactNode {
  const parts = text.split(BLOCKED_RE)
  return (
    <span key={key}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-xs bg-danger-soft px-0.5 font-semibold text-danger underline decoration-wavy">
            {p}
            <span className="sr-only"> (cụm từ bị chặn)</span>
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  )
}

const OFF_PATH: readonly CaseState[] = ['RETURNED', 'REVOKED', 'CLOSED']

export function ApprovalTab() {
  const { analysis, baseline, caseId } = useCase()
  const record = useCaseStore((s) => s.byCase[caseId]) ?? useCaseStore.getState().get(caseId)
  const consent = useConsentStore((s) => s.byCase[caseId])
  const entries = useAuditStore((s) => s.entries)
  const revoked = isConsentRevoked(consent)
  const locked = analysis.decision === 'DO_NOT_BORROW' || analysis.decision === 'NON_CREDIT'

  const seed = useMemo(() => buildDraft(analysis).text, [analysis])
  const [text, setText] = useState<string>(record.draftText ?? seed)
  const [releaseOpen, setReleaseOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnReason, setReturnReason] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { permissions, config } = usePermissions()
  const stateLocked = record.state === 'RELEASED' || record.state === 'REVOKED' || record.state === 'CLOSED'
  const readOnly = stateLocked || !permissions.canEditDraft
  const roleName = config?.shortLabel ?? 'Vai trò này'
  const editReason = permissions.canEditDraft ? null : `${roleName} chỉ xem bản nháp, không có quyền chỉnh sửa.`
  const releaseReason = permissions.canRelease ? null : `${roleName} không có quyền ký duyệt và gửi khuyến nghị cho khách.`
  const returnReason403 = permissions.canReturnCase ? null : `${roleName} không có quyền trả lại hồ sơ.`

  // seed the store with the AI draft once (not an RM edit)
  useEffect(() => {
    if (useCaseStore.getState().get(caseId).draftText === null) useCaseStore.getState().setDraft(caseId, seed, false)
  }, [caseId, seed])

  const commit = (value: string) => {
    if (value !== (useCaseStore.getState().get(caseId).draftText ?? '')) useCaseStore.getState().setDraft(caseId, value, true)
  }
  const onChange = (value: string) => {
    setText(value)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => commit(value), 600)
  }
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const blocked = findBlockedPhrases(text)
  const creditMention = locked && /\bP-[A-Z0-9-]+\b/.test(text)

  const check = useMemo(() => useCaseStore.getState().checkRelease(caseId), [record, consent, caseId]) // eslint-disable-line react-hooks/exhaustive-deps
  const reasons: string[] = [...(check.ok ? [] : check.reasons)]
  if (containsBlockedPhrase(text) && !reasons.some((r) => r.includes('(chặn từ ngữ)'))) reasons.push(`Bản nháp đang soạn chứa cụm từ bị chặn: ${blocked.join(', ')} (chặn từ ngữ).`)
  if (creditMention) reasons.push('Khách này chưa nên vay lúc này: bản nháp không nhắc tới sản phẩm vay nào.')
  const canRelease = reasons.length === 0 && text === (record.draftText ?? '') && !readOnly && permissions.canRelease

  const reachedIdx = Math.max(-1, ...record.history.map((h) => LIFECYCLE_ORDER.indexOf(h.state)))
  const curIdx = LIFECYCLE_ORDER.indexOf(record.state)
  const caseEntries = entries.filter((e) => e.caseId === caseId).slice(-8).reverse()

  const doRelease = () => {
    commit(text)
    const res = useCaseStore.getState().release(caseId)
    setReleaseOpen(false)
    if (res.ok) toast.success('Đã gửi tới khách hàng', 'Khuyến nghị được phát hành kèm thông báo tư vấn bắt buộc và ghi vào nhật ký.')
    else toast.error('Không thể phát hành', res.reasons[0])
  }

  const doReturn = () => {
    useCaseStore.getState().returnCase(caseId, returnReason.trim())
    setReturnOpen(false)
    setReturnReason('')
    toast.success('Đã trả lại để làm rõ', 'Lý do được ghi vào nhật ký.')
  }

  return (
    <div className="space-y-8 pt-6">
      {revoked || record.state === 'REVOKED' ? (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger bg-danger-soft p-4 text-danger">
          <AlertOctagon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div className="text-sm">
            <strong>Đã dừng: khách hàng khách ngừng chia sẻ.</strong> Công cụ ngừng chạy và bản nháp chưa gửi đã bị vô hiệu. Không thể phát hành cho tới khi đồng ý được cấp lại.
          </div>
        </div>
      ) : null}

      <section aria-labelledby="life-h" className="space-y-3">
        <SectionTitle hint="Tiến độ hồ sơ">
          <span id="life-h">Duyệt và gửi khách</span>
        </SectionTitle>
        <Card variant="flat">
          <CardContent className="space-y-3 pt-5">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Các bước vòng đời">
              {LIFECYCLE_ORDER.map((s, i) => {
                const done = i < curIdx || (curIdx === -1 && i <= reachedIdx)
                const current = s === record.state
                return (
                  <li key={s} aria-current={current ? 'step' : undefined} className="flex items-center gap-2 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        current ? 'bg-accent text-accent-fg' : done ? 'bg-success-soft text-success' : 'bg-surface-sunken text-fg-muted'
                      }`}
                    >
                      {done ? <Check className="size-3" aria-hidden="true" /> : current ? <Sparkles className="size-3" aria-hidden="true" /> : <Circle className="size-3" aria-hidden="true" />}
                      {CASE_STATE_LABELS[s]}
                    </span>
                    {i < LIFECYCLE_ORDER.length - 1 ? <span aria-hidden="true" className="text-fg-muted">→</span> : null}
                  </li>
                )
              })}
            </ol>
            {OFF_PATH.includes(record.state) ? (
              <Badge variant={record.state === 'REVOKED' ? 'danger' : 'warning'}>Ngoài luồng chính: {CASE_STATE_LABELS[record.state]}</Badge>
            ) : null}
            <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
              <ShieldCheck className="size-4" aria-hidden="true" /> Khách cho phép dùng dữ liệu (lần {consent?.version ?? 0}):
              {CONSENT_SCOPES.map((s) => (
                <Badge key={s} variant={consent?.scopes[s] === 'ACTIVE' ? 'success' : 'danger'}>
                  {SCOPE_LABELS[s]}: {consent?.scopes[s] === 'ACTIVE' ? 'đã đồng ý' : 'chưa đồng ý'}
                </Badge>
              ))}
            </p>
          </CardContent>
        </Card>
      </section>

      {locked ? (
        <p className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
          Lúc này vay thêm chưa giúp được khách, nên bản gửi chỉ gồm tư vấn cải thiện lãi và dòng tiền, không kèm sản phẩm vay, vì chi phí đang vượt lãi gộp.
        </p>
      ) : null}

      <section aria-labelledby="draft-h" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card variant="raised">
          <CardHeader>
            <CardTitle id="draft-h">Bản tư vấn gửi khách</CardTitle>
            <CardDescription>Sửa trực tiếp được. Mọi chỉnh sửa đều được lưu lại và số liệu được kiểm tra lại.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="draft-text">Nội dung</Label>
            <Textarea
              id="draft-text"
              value={text}
              readOnly={readOnly}
              onChange={(e) => onChange(e.target.value)}
              onBlur={() => {
                if (timer.current) clearTimeout(timer.current)
                commit(text)
              }}
              className="min-h-72 text-sm leading-relaxed"
              aria-invalid={blocked.length > 0}
              aria-describedby="draft-blocked"
            />
            <div className="flex flex-wrap items-center gap-2" id="draft-blocked">
              {blocked.length > 0 ? (
                <>
                  <Badge variant="danger">Từ ngữ không được phép: {blocked.join(', ')}</Badge>
                  <WhyDisabled reason={editReason}>
                  <Button
                    size="sm"
                    variant="accent"
                    disabled={readOnly}
                    onClick={() => {
                      const clean = sanitizeWording(text)
                      setText(clean)
                      commit(clean)
                      toast.info('Đã làm sạch từ ngữ', 'Cụm từ bị chặn được thay bằng cách diễn đạt tư vấn trung tính.')
                    }}
                  >
                    <Sparkles aria-hidden="true" /> Làm sạch từ ngữ
                  </Button>
                  </WhyDisabled>
                </>
              ) : (
                <Badge variant="success">
                  <CheckCircle2 className="size-3" aria-hidden="true" /> Từ ngữ hợp lệ
                </Badge>
              )}
            </div>
            {record.edited ? (
              <div className="space-y-1">
                <Label htmlFor="rationale">Lý do chỉnh sửa (bắt buộc, tối thiểu 10 ký tự)</Label>
                <Textarea
                  id="rationale"
                  value={record.rationale}
                  onChange={(e) => useCaseStore.getState().setRationale(caseId, e.target.value)}
                  className="min-h-20"
                  aria-invalid={record.rationale.trim().length < 10}
                  readOnly={readOnly}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card variant="flat">
          <CardHeader>
            <CardTitle className="text-base">Khách sẽ thấy</CardTitle>
            <CardDescription>Bấm ƒ để xem nguồn từng con số. Từ ngữ không được phép sẽ tô đỏ.</CardDescription>
          </CardHeader>
          <CardContent className="whitespace-pre-line text-sm leading-relaxed">{renderWithChips(text, analysis, highlight)}</CardContent>
        </Card>
      </section>

      {isConsentActive(consent) ? (
        <Card variant="raised" aria-labelledby="report-h">
          <CardHeader>
            <CardTitle id="report-h">Bản tư vấn đầy đủ khách sẽ mở</CardTitle>
            <CardDescription>AI chuẩn bị, bạn đọc lại rồi mới ký. Khách thấy đúng bản này, gồm cả biểu đồ.</CardDescription>
          </CardHeader>
          <CardContent>
            <AdviceReport analysis={baseline} message={text} />
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="flags-h" className="space-y-3">
        <SectionTitle hint="Đánh dấu từng điểm đã đọc trước khi gửi khách">
          <span id="flags-h">Điểm cần lưu ý trước khi gửi</span>
        </SectionTitle>
        <Card variant="raised">
          <CardContent className="space-y-3 pt-5">
            {RISK_FLAGS.map((fl) => (
              <div key={fl.id} className="flex items-start gap-3">
                <WhyDisabled reason={editReason}>
                  <Checkbox
                    id={fl.id}
                    checked={!!record.ticks[fl.id]}
                    disabled={readOnly}
                    onCheckedChange={() => useCaseStore.getState().toggleTick(caseId, fl.id)}
                  />
                </WhyDisabled>
                <Label htmlFor={fl.id} className="flex flex-col gap-0.5 font-normal">
                  <span className="font-semibold">{fl.label}</span>
                  <span className="text-xs text-fg-muted">{fl.detail}</span>
                </Label>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="gate-h" className="space-y-3">
        <SectionTitle>
          <span id="gate-h">Trước khi gửi</span>
        </SectionTitle>
        <Card variant="flat" className={cn('relative', reasons.length === 0 ? 'border-success' : 'border-warning')}>
          {canRelease ? <BorderBeam size={140} duration={10} /> : null}
          <CardContent className="space-y-4 pt-5">
            {reasons.length === 0 && !stateLocked ? (
              <p role="status" className="flex items-center gap-2 text-sm text-success">
                <CheckCircle2 className="size-4" aria-hidden="true" /> Đã đủ điều kiện để gửi.
              </p>
            ) : stateLocked && record.state === 'RELEASED' ? (
              <p role="status" className="flex items-center gap-2 text-sm text-success">
                <CheckCircle2 className="size-4" aria-hidden="true" /> Đã gửi khách. Nội dung không sửa được nữa.
              </p>
            ) : (
              <ul aria-live="polite" className="space-y-1.5 text-sm">
                {reasons.map((r) => (
                  <li key={r} className="flex items-start gap-2 text-warning">
                    <AlertOctagon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span className="text-fg">{r}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <WhyDisabled reason={releaseReason}>
                <Button variant="accent" disabled={!canRelease} onClick={() => setReleaseOpen(true)}>
                  <Send aria-hidden="true" /> {locked ? 'Gửi tư vấn không cần vay' : 'Ký và gửi khách'}
                </Button>
              </WhyDisabled>
              <WhyDisabled reason={returnReason403}>
                <Button variant="outline" disabled={stateLocked || !permissions.canReturnCase || record.state === 'RETURNED'} onClick={() => setReturnOpen(true)}>
                  <CornerUpLeft aria-hidden="true" /> Yêu cầu làm rõ
                </Button>
              </WhyDisabled>
            </div>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="worm-h" className="space-y-3">
        <SectionTitle hint="Chỉ ghi thêm, không sửa, không xoá">
          <span id="worm-h">Nhật ký của hồ sơ</span>
        </SectionTitle>
        <Card variant="flat">
          <CardContent className="pt-5">
            {caseEntries.length === 0 ? (
              <p className="text-sm text-fg-muted">Chưa có bản ghi nào cho hồ sơ này.</p>
            ) : (
              <ol className="space-y-3 border-l border-border-strong pl-4">
                {caseEntries.map((e) => (
                  <li key={e.seq} className="relative text-sm">
                    <span aria-hidden="true" className="absolute -left-[1.4rem] top-1.5 size-2 rounded-full bg-accent" />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{AUDIT_ACTION_LABELS[e.action]}</Badge>
                      <span className="font-mono text-2xs text-fg-muted">
                        #{e.seq} · {e.ts} · {e.actor}
                      </span>
                    </div>
                    <p className="text-fg-muted">{e.detail}</p>
                    <p className="font-mono text-2xs text-fg-muted">hash {e.hash} ← {e.prevHash}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </section>

      <Dialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xác nhận gửi tới khách hàng</DialogTitle>
            <DialogDescription>
              Nội dung sẽ hiển thị ở trang của khách kèm thông báo tư vấn bắt buộc. Đây không phải quyết định phê duyệt tín dụng.
            </DialogDescription>
          </DialogHeader>
          <AdvisoryNotice compact />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReleaseOpen(false)}>
              Huỷ
            </Button>
            <Button variant="accent" onClick={doRelease}>
              <Send aria-hidden="true" /> Xác nhận gửi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Yêu cầu làm rõ</DialogTitle>
            <DialogDescription>Ghi lý do để hệ thống gửi câu hỏi làm rõ cho khách hàng hoặc đội phân tích.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="return-reason">Lý do (tối thiểu 10 ký tự)</Label>
          <Textarea id="return-reason" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReturnOpen(false)}>
              Huỷ
            </Button>
            <Button variant="accent" disabled={returnReason.trim().length < 10} onClick={doReturn}>
              <CornerUpLeft aria-hidden="true" /> Trả lại
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
