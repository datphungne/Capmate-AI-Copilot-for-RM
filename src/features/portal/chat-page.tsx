import { businessName, withBusinessName } from '@/data/business-names'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowRight, Bot, Eye, RotateCcw, Send, ShieldAlert, ShieldCheck, Sparkles, User } from 'lucide-react'
import { Link } from 'react-router'
import { FactChip } from '@/components/shared'
import { Badge, Button, Card, Label, Textarea } from '@/components/ui'
import { analyzeCase } from '@/engine'
import { buildWelcomeMessage, type CustomerChatContext, type CustomerChatSuggestedAction } from '@/engine/customerChat'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { useCaseStore } from '@/store/caseStore'
import { isConsentActive, useConsentStore } from '@/store/consentStore'
import { useCustomerChatStore } from '@/store/customerChatStore'
import type { PortalProfile } from './portal-data'
import { formatIctTimestamp } from './portal-data'
import { Helper, QuietAdvisory, usePortalTo } from './portal-ui'

interface DisplayMessage {
  id: string
  role: 'customer' | 'agent'
  text: string
  ts: string | null
  factIds: readonly string[]
  guardrails: readonly string[]
  suggestedAction: CustomerChatSuggestedAction | null
  quickReplies: readonly string[]
}

const EMPTY_MESSAGES: readonly never[] = []

function guardrailVariant(label: string): 'danger' | 'warning' | 'info' | 'outline' {
  if (/P08|DO_NOT_BORROW|H1|NFR-04/i.test(label)) return 'danger'
  if (/H3: Chờ|H4/i.test(label)) return 'warning'
  if (/FR-15|H2|US-10|FR-12/i.test(label)) return 'info'
  return 'outline'
}

const GUARDRAIL_TEXT: readonly (readonly [RegExp, string])[] = [
  [/^H1/, 'Chỉ dùng dữ liệu bạn cho phép'],
  [/^H2/, 'Hỏi tối đa 3 câu để làm rõ'],
  [/^H3: Chờ/, 'Chờ chuyên viên duyệt'],
  [/^H3/, 'Chuyên viên đã duyệt'],
  [/^H4/, 'Chỉ tư vấn, không cam kết vay'],
  [/^P08/, 'Lúc này không nên vay thêm'],
  [/^FR-15/, 'Tính bằng công thức, không phải AI đoán'],
  [/^BR-SCOPE-01: Chỉ/, 'Chỉ sản phẩm VPBank'],
  [/^BR-SCOPE-01/, 'So sánh nhiều ngân hàng'],
  [/^BR-ADVISORY/, 'Ưu tiên cách không cần vay'],
  [/^FR-12/, 'Ngân hàng tự lấy được thì không hỏi bạn'],
  [/^NFR-01/, 'Số nào cũng xem được nguồn'],
  [/^NFR-04/, 'Chỉ xem hồ sơ của bạn'],
]

/** Rule codes stay in the audit log; customers read the plain meaning. */
function guardrailLabel(code: string): string {
  return GUARDRAIL_TEXT.find(([pattern]) => pattern.test(code))?.[1] ?? code.replace(/^[A-Z]+(?:-[A-Z]+)*-?\d*:\s*/, '')
}

export function ChatPage({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const { permissions, config } = usePermissions()
  const consentOk = useConsentStore((s) => isConsentActive(s.byCase[profile.id]))
  const caseRec = useCaseStore((s) => s.byCase[profile.id])
  const caseState = caseRec?.state ?? 'DETECTED'
  const draftText = caseRec?.draftText ?? null

  const persistedMessages = useCustomerChatStore((s) => s.byCase[profile.id] ?? EMPTY_MESSAGES)
  const sendMessage = useCustomerChatStore((s) => s.sendMessage)
  const clearConversation = useCustomerChatStore((s) => s.clearConversation)

  const analysis = useMemo(() => analyzeCase(profile.sme), [profile.sme])
  const chatCtx = useMemo<CustomerChatContext>(
    () => ({
      profile: {
        id: profile.id,
        token: profile.token,
        kind: profile.kind,
        sme: profile.sme,
      },
      analysis,
      consentActive: consentOk,
      caseState,
      draftText,
    }),
    [profile.id, profile.token, profile.kind, profile.sme, analysis, consentOk, caseState, draftText],
  )

  const welcome = useMemo(() => buildWelcomeMessage(chatCtx), [chatCtx])

  const displayMessages = useMemo<readonly DisplayMessage[]>(() => {
    const first: DisplayMessage = {
      id: `welcome-${profile.id}-${consentOk ? 'on' : 'off'}`,
      role: 'agent',
      text: welcome.text,
      ts: null,
      factIds: welcome.factIds,
      guardrails: welcome.guardrails,
      suggestedAction: welcome.suggestedAction ?? null,
      quickReplies: welcome.quickReplies,
    }
    const rest: DisplayMessage[] = persistedMessages.map((m) => {
      const redactFinancial = !consentOk && m.role === 'agent' && (m.factIds?.length ?? 0) > 0
      if (redactFinancial) {
        return {
          id: m.id,
          role: m.role,
          text: 'Nội dung chứa số liệu tài chính trước đây đã được ẩn tạm thời do bạn đã tắt hoặc thu hồi quyền chia sẻ dữ liệu (H1 Consent Gate).',
          ts: m.ts,
          factIds: [],
          guardrails: ['H1: Consent Gate'],
          suggestedAction: { label: 'Bật quyền chia sẻ', to: '/consent' },
          quickReplies: [],
        }
      }
      return {
        id: m.id,
        role: m.role,
        text: m.text,
        ts: m.ts,
        factIds: m.factIds ?? [],
        guardrails: m.guardrails ?? [],
        suggestedAction: m.suggestedAction ?? null,
        quickReplies: m.quickReplies ?? [],
      }
    })
    return [first, ...rest]
  }, [profile.id, consentOk, welcome, persistedMessages])

  const latestQuickReplies = useMemo(() => {
    for (let i = displayMessages.length - 1; i >= 0; i--) {
      const m = displayMessages[i]
      if (m && m.role === 'agent' && m.quickReplies.length > 0) return m.quickReplies
    }
    return welcome.quickReplies
  }, [displayMessages, welcome.quickReplies])

  const lastQuestionId = persistedMessages.findLast((m) => m.role === 'customer')?.id
  const [input, setInput] = useState('')
  const lastQuestionRef = useRef<HTMLDivElement>(null)
  const prevCount = useRef(persistedMessages.length)

  useEffect(() => {
    if (persistedMessages.length > prevCount.current) {
      // keep the customer's own question at the top so the answer reads from its first line
      const question = lastQuestionRef.current
      const log = question?.parentElement
      if (question && log) {
        const top = log.scrollTop + question.getBoundingClientRect().top - log.getBoundingClientRect().top - 12
        log.scrollTo({ top, behavior: 'smooth' })
      }
    }
    prevCount.current = persistedMessages.length
  }, [persistedMessages.length])

  function submitText(raw: string) {
    const res = sendMessage(profile.id, raw, chatCtx)
    if (res) setInput('')
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    submitText(input)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submitText(input)
    }
  }

  const scopeLabel = profile.sme.sc === 'm' ? 'So nhiều ngân hàng' : 'Sản phẩm VPBank'
  const isStaffPreview = !permissions.ownBusinessOnly

  return (
    <div className="min-w-0 space-y-5">
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="size-5 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="text-lg font-semibold leading-snug tracking-tight text-fg sm:text-xl">
                Trợ lý CapMate tư vấn dòng tiền
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="max-sm:hidden">
                {businessName(profile.id)}
              </Badge>
              <Badge variant="secondary" className="max-sm:hidden">{scopeLabel}</Badge>
              <Badge variant={consentOk ? 'success' : 'danger'} className="max-sm:hidden">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                {consentOk ? 'Đã bật chia sẻ dữ liệu' : 'Chưa bật chia sẻ dữ liệu'}
              </Badge>
              <Badge variant={caseState === 'RELEASED' ? 'success' : 'warning'}>
                {caseState === 'RELEASED' ? 'Chuyên viên đã gửi tư vấn' : 'Chờ chuyên viên duyệt'}
              </Badge>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={persistedMessages.length === 0}
            onClick={() => clearConversation(profile.id)}
            className="shrink-0"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Làm mới
          </Button>
        </div>
      </Card>

      {isStaffPreview ? (
        <p
          role="note"
          className="flex items-start gap-2 rounded-card border border-border-default bg-surface-sunken p-3 text-sm leading-normal text-fg-muted"
        >
          <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Chế độ xem trước của {config?.shortLabel ?? 'nhân viên'}: mô phỏng hội thoại góc nhìn khách hàng cho hồ sơ{' '}
            <strong className="text-fg">{businessName(profile.id)}</strong>. Bạn có thể gửi câu hỏi thử nghiệm ngay bên dưới.
          </span>
        </p>
      ) : null}

      {!consentOk ? (
        <Card className="border-warning-line bg-warning-soft p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <p className="text-base font-semibold text-fg">Bạn chưa bật đủ quyền chia sẻ dữ liệu</p>
                <p className="text-sm leading-relaxed text-fg-muted">
                  Trợ lý CapMate không truy cập hay hiển thị số liệu tài chính khi bạn chưa bật đủ 3 quyền chia sẻ dữ liệu.
                </p>
              </div>
            </div>
            <Button asChild size="lg" className="w-full shrink-0 sm:w-auto">
              <Link to={to('/consent')}>Bật quyền chia sẻ</Link>
            </Button>
          </div>
        </Card>
      ) : null}

      <Card className="min-w-0 overflow-hidden">
        <div
          role="log"
          aria-live="polite"
          aria-label="Hội thoại với trợ lý CapMate"
          className="max-h-[27rem] min-h-72 space-y-4 sm:max-h-[34rem] overflow-y-auto p-4 sm:p-5"
        >
          {displayMessages.map((msg) => {
            const isUser = msg.role === 'customer'
            return (
              <div key={msg.id} ref={msg.id === lastQuestionId ? lastQuestionRef : undefined} className={cn('flex min-w-0', isUser ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'min-w-0 space-y-2.5 rounded-2xl px-4 py-3 text-[15px] leading-relaxed',
                    isUser
                      ? 'max-w-[88%] rounded-br-sm bg-accent text-accent-fg sm:max-w-[80%]'
                      : 'max-w-[95%] rounded-bl-sm border border-border-subtle bg-surface-sunken text-fg sm:max-w-[88%]',
                  )}
                >
                  <div
                    className={cn(
                      'flex flex-wrap items-center gap-2 text-xs font-semibold',
                      isUser ? 'text-accent-fg/90' : 'text-fg-muted',
                    )}
                  >
                    {isUser ? (
                      <>
                        <User className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Bạn</span>
                      </>
                    ) : (
                      <>
                        <Bot className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                        <span>Trợ lý CapMate</span>
                      </>
                    )}
                    {msg.ts ? (
                      <span className="ml-auto font-figure text-2xs font-normal tabular-nums">
                        {formatIctTimestamp(msg.ts)}
                      </span>
                    ) : null}
                  </div>

                  <p className="whitespace-pre-line break-words">{withBusinessName(msg.text, profile.id)}</p>

                  {!isUser && msg.guardrails.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {msg.guardrails.map((g) => (
                        <Badge key={g} variant={guardrailVariant(g)} className="whitespace-normal break-words text-left">
                          {guardrailLabel(g)}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  {!isUser && msg.factIds.length > 0 ? (
                    <details className="border-t border-border-subtle pt-2">
                      <summary className="cursor-pointer text-xs font-medium text-fg-muted">Xem nguồn của {msg.factIds.length} con số</summary>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {msg.factIds.map((fid) => (
                        <FactChip
                          key={fid}
                          fact={analysis.facts.get(fid)}
                          id={fid}
                          showId
                          className="max-w-full break-all"
                        />
                      ))}
                      </div>
                    </details>
                  ) : null}

                  {!isUser && msg.suggestedAction && msg.suggestedAction.to ? (
                    <div className="pt-1">
                      <Button asChild variant="outline" size="sm">
                        <Link to={to(msg.suggestedAction.to)}>
                          {msg.suggestedAction.label}
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>

        {latestQuickReplies.length > 0 ? (
          <div className="border-t border-border-subtle bg-surface-raised px-4 py-3 sm:px-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted max-sm:sr-only">Câu hỏi gợi ý</p>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
              {latestQuickReplies.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => submitText(suggestion)}
                  className="min-h-9 w-max max-w-64 shrink-0 sm:w-auto sm:max-w-full sm:shrink rounded-full border border-border-default bg-surface-sunken px-3 py-1.5 text-left text-sm font-medium text-fg transition-colors hover:border-accent-line hover:bg-accent-soft hover:text-accent-soft-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-2 border-t border-border-subtle bg-surface-raised p-3 sm:p-5">
          <Label htmlFor="customer-chat-input" className="block text-sm font-semibold text-fg max-sm:sr-only">
            Nhắn tin cho trợ lý CapMate
          </Label>
          <div className="flex items-end gap-2">
            <Textarea
              id="customer-chat-input"
              aria-label="Nhắn tin cho trợ lý CapMate"
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Hỏi về tiền, giấy tờ, cách vay…"
              className="min-h-12 flex-1 resize-none text-base"
            />
            <Button type="submit" size="lg" disabled={input.trim().length === 0} className="shrink-0 max-sm:px-4">
              <Send className="size-4" aria-hidden="true" />
              <span className="max-sm:sr-only">Gửi</span>
            </Button>
          </div>
          <Helper>Số điện thoại, mã số thuế, email bạn gõ vào đây sẽ được che đi.</Helper>
        </form>
      </Card>

      <QuietAdvisory />
    </div>
  )
}
