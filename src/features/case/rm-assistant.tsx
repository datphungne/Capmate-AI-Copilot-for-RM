import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Bot, Check, Send, Undo2, X } from 'lucide-react'
import { Button, Input, Label, toast } from '@/components/ui'
import { renderWithChips } from '@/features/case-decision/decision-shared'
import { businessName } from '@/data/business-names'
import { businessToken } from '@/data/cases'
import { maskPiiText } from '@/engine/customerChat'
import { replyToRm, rmQuickAsks, type RmAssistantReply } from '@/engine/rmAssistant'
import { usePermissions } from '@/hooks/usePermissions'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { useAuthStore } from '@/store/authStore'
import { useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { useCase } from './case-context'

interface Turn {
  id: number
  question: string
  reply: RmAssistantReply
}

const MAX_QUESTION = 300
const LOCKED_STATES = ['RELEASED', 'REVOKED', 'CLOSED']

function nowIct(): string {
  return `${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`
}

/** Side panel where the RM questions the case and asks for a rewrite. The assistant proposes; only the RM applies. */
export function RmAssistant({ onDraftApplied }: { onDraftApplied: () => void }) {
  const { caseId, baseline } = useCase()
  const { permissions } = usePermissions()
  const consentActive = useConsentStore((s) => s.canQuery(caseId))
  const state = useCaseStore((s) => s.byCase[caseId]?.state)
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<readonly Turn[]>([])
  const [applied, setApplied] = useState<{ turnId: number; previous: string } | null>(null)
  const lastRef = useRef<HTMLLIElement>(null)
  const name = businessName(caseId)

  useEffect(() => {
    lastRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [turns.length])

  if (!permissions.canEditDraft) return null
  const draftLocked = state !== undefined && LOCKED_STATES.includes(state)

  function ask(raw: string) {
    const question = raw.trim().slice(0, MAX_QUESTION)
    if (!question) return
    const token = businessToken(caseId)
    const reply = replyToRm(question, { token, analysis: baseline, consentActive })
    setTurns((t) => [...t, { id: t.length + 1, question, reply }])
    setInput('')
    useAuditStore.getState().append({
      ts: nowIct(),
      actor: `rm:${useAuthStore.getState().user?.id ?? 'unknown'}`,
      actorKind: 'rm',
      action: 'RM_CHAT',
      caseId,
      businessToken: token,
      detail: `RM hỏi trợ lý [${reply.intent}]: "${maskPiiText(question).slice(0, 120)}"`,
      traceId: newTraceId(),
      consentVersion: `consent-v${useConsentStore.getState().get(caseId).version}`,
    })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    ask(input)
  }

  function apply(turn: Turn) {
    if (!turn.reply.draft) return
    const cases = useCaseStore.getState()
    setApplied({ turnId: turn.id, previous: cases.get(caseId).draftText ?? '' })
    cases.setDraft(caseId, turn.reply.draft, true)
    onDraftApplied()
    toast.success('Đã đưa vào bản tư vấn', 'Bạn sửa thêm được. Khách chỉ nhận sau khi bạn ký gửi.')
  }

  function undo() {
    if (!applied) return
    useCaseStore.getState().setDraft(caseId, applied.previous, true)
    setApplied(null)
    onDraftApplied()
  }

  if (!open)
    return (
      <Button variant="accent" size="lg" className="fixed bottom-6 right-6 z-30 rounded-full shadow-lg" onClick={() => setOpen(true)}>
        <Bot aria-hidden="true" /> Hỏi trợ lý CapMate
      </Button>
    )

  return (
    <aside aria-label="Trợ lý CapMate của chuyên viên" className="fixed bottom-0 right-0 top-16 z-30 flex w-[min(28rem,100vw)] flex-col border-l border-border-subtle bg-surface-raised shadow-xl">
      <header className="flex items-center gap-3 border-b border-border-subtle px-5 py-3.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"><Bot className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Trợ lý CapMate</h2>
          <p className="truncate text-sm text-fg-muted">Đang xem hồ sơ {name}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Đóng trợ lý" onClick={() => setOpen(false)}><X aria-hidden="true" /></Button>
      </header>

      <ol role="log" aria-live="polite" aria-label="Hội thoại với trợ lý" className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {turns.length === 0 ? <li className="text-[15px] leading-relaxed text-fg-muted">Bạn cần gì cho khách này? Số nào tôi đưa ra cũng bấm ƒ để xem nguồn được.</li> : null}
        {turns.map((t, i) => (
          <li key={t.id} ref={i === turns.length - 1 ? lastRef : undefined} className="scroll-mt-4 space-y-3">
            <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm bg-accent px-4 py-2.5 text-[15px] leading-relaxed text-accent-fg">{t.question}</p>
            <div className="max-w-[96%] space-y-3 rounded-2xl rounded-bl-sm bg-surface-sunken px-4 py-3 text-[15px] leading-relaxed">
              <div className="whitespace-pre-line">{renderWithChips(t.reply.text, baseline)}</div>
              {t.reply.draft ? (
                <>
                  <div className="max-h-72 overflow-y-auto whitespace-pre-line rounded-lg border border-border-default bg-surface-raised p-3 text-sm leading-relaxed">{renderWithChips(t.reply.draft, baseline)}</div>
                  {applied?.turnId === t.id ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-success">
                      <Check className="size-4" aria-hidden="true" /> Đã đưa vào bản tư vấn
                      <Button size="sm" variant="ghost" disabled={draftLocked} onClick={undo}><Undo2 aria-hidden="true" /> Lấy lại bản cũ</Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="accent" disabled={draftLocked} onClick={() => apply(t)}>Đưa vào bản tư vấn <ArrowRight aria-hidden="true" /></Button>
                  )}
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <div className="space-y-3 border-t border-border-subtle px-5 py-4">
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
          {rmQuickAsks(baseline).map((s) => (
            <button key={s} type="button" onClick={() => ask(s)} className="w-max max-w-60 shrink-0 rounded-xl border border-border-default bg-surface-raised px-3 py-2 text-left text-sm font-medium transition-colors hover:border-accent-line hover:bg-accent-soft hover:text-accent-soft-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {s}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-center gap-2">
          <Label htmlFor="rm-assistant-input" className="sr-only">Hỏi trợ lý</Label>
          <Input id="rm-assistant-input" value={input} maxLength={MAX_QUESTION} autoComplete="off" placeholder="Hỏi về khách này…" onChange={(e) => setInput(e.target.value)} />
          <Button type="submit" size="icon" variant="accent" aria-label="Gửi câu hỏi" disabled={!input.trim()}><Send aria-hidden="true" /></Button>
        </form>
      </div>
    </aside>
  )
}
