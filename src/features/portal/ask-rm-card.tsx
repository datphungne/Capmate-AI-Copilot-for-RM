import { useState } from 'react'
import { CalendarCheck, MessageCircleQuestion } from 'lucide-react'
import { Button, Card, Label, Textarea, toast } from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { ASK_TOPICS, CALL_SLOT_LABELS, useAdviceRequestStore, type AskTopic, type CallSlot } from '@/store/adviceRequestStore'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { useNotificationStore } from '@/store/notificationStore'
import type { PortalProfile } from './portal-data'

const SLOTS = Object.keys(CALL_SLOT_LABELS) as CallSlot[]

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'min-h-11 rounded-full border px-4 py-2 text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        on ? 'border-accent bg-accent-soft font-semibold text-accent-soft-fg' : 'border-border-subtle bg-surface hover:bg-surface-sunken',
      )}
    >
      {children}
    </button>
  )
}

/**
 * Second entry door: the client asks for advice themselves. The analysed file goes to the RM
 * with the chosen call time; nothing is sent to the client before the RM answers.
 */
interface AskRmCardProps {
  profile: PortalProfile
  /** the RM has already sent signed advice: the card books a follow-up call about it */
  released?: boolean
}

export function AskRmCard({ profile, released = false }: AskRmCardProps) {
  const existing = useAdviceRequestStore((s) => s.byCase[profile.id])
  const request = useAdviceRequestStore((s) => s.request)
  const cancel = useAdviceRequestStore((s) => s.cancel)
  const { permissions } = usePermissions()
  const [slot, setSlot] = useState<CallSlot>('tomorrow_am')
  const [topics, setTopics] = useState<readonly AskTopic[]>(['Có cần vay không'])
  const [note, setNote] = useState('')
  const readOnly = !permissions.canUploadDocuments

  const toggle = (t: AskTopic) => setTopics((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))

  const send = () => {
    if (topics.length === 0) {
      toast.error('Chọn ít nhất một điều bạn muốn hỏi', 'Để chuyên viên chuẩn bị đúng câu trả lời cho bạn.')
      return
    }
    request({ caseId: profile.id, token: profile.token, slot, topics, note })
    useAuditStore.getState().append({
      actor: `customer:${profile.token}`,
      actorKind: 'customer',
      action: 'ADVICE_REQUESTED',
      caseId: profile.id,
      businessToken: profile.token,
      detail: `Khách nhờ tư vấn (${topics.join(', ')}), muốn gọi: ${CALL_SLOT_LABELS[slot]}`,
      traceId: newTraceId(),
      consentVersion: null,
    })
    useNotificationStore.getState().push({
      kind: 'case_update',
      caseId: profile.id,
      title: `${profile.token}: khách nhờ gọi tư vấn`,
      body: `Hẹn ${CALL_SLOT_LABELS[slot].toLowerCase()}. Hồ sơ và phân tích đã có sẵn.`,
    })
    toast.success('Đã gửi cho chuyên viên', 'Chuyên viên sẽ gọi bạn đúng giờ đã hẹn.')
  }

  if (existing) {
    return (
      <Card className="space-y-3 border-success-line bg-success-soft/60 p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <CalendarCheck aria-hidden className="size-5 text-success" /> Chuyên viên đã nhận lịch hẹn của bạn
        </h2>
        <p className="text-[15px] leading-relaxed">
          Giờ gọi: <strong>{CALL_SLOT_LABELS[existing.slot]}</strong>. Bạn muốn hỏi: {existing.topics.join(', ')}.
        </p>
        <p className="text-sm text-fg-muted">Chuyên viên đã có sẵn hồ sơ của bạn, không cần kể lại từ đầu.</p>
        <Button variant="ghost" size="sm" disabled={readOnly} onClick={() => cancel(profile.id)}>
          Đổi giờ hoặc huỷ
        </Button>
      </Card>
    )
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <MessageCircleQuestion aria-hidden className="size-5 text-accent" /> {released ? 'Hẹn gọi với chuyên viên' : 'Nhờ chuyên viên tư vấn'}
        </h2>
        <p className="text-[15px] leading-relaxed text-fg-muted">
          {released
            ? 'Chọn giờ bạn rảnh, chuyên viên sẽ gọi. Hồ sơ đã có sẵn, bạn không phải kể lại từ đầu.'
            : 'Chọn giờ bạn rảnh, chuyên viên sẽ gọi và nói rõ: có cần vay không, vay bao nhiêu, có cách nào khỏi vay không.'}
        </p>
      </div>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold">Bạn muốn hỏi điều gì?</legend>
        <div className="flex flex-wrap gap-2">
          {ASK_TOPICS.map((t) => (
            <Chip key={t} on={topics.includes(t)} onClick={() => toggle(t)}>
              {t}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-semibold">Gọi cho bạn lúc nào thì tiện?</legend>
        <div className="flex flex-wrap gap-2">
          {SLOTS.map((s) => (
            <Chip key={s} on={slot === s} onClick={() => setSlot(s)}>
              {CALL_SLOT_LABELS[s]}
            </Chip>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="ask-note">Nhắn thêm cho chuyên viên (không bắt buộc)</Label>
        <Textarea id="ask-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: sắp có đơn hàng lớn tháng sau" />
      </div>
      <Button size="lg" className="w-full sm:w-auto" onClick={send} disabled={readOnly}>
        Gửi cho chuyên viên
      </Button>
    </Card>
  )
}
