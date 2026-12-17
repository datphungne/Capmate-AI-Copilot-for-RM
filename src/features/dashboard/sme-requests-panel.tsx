import { ArrowRight, MessageCircleQuestion } from 'lucide-react'
import { Link } from 'react-router'
import { Badge, Button } from '@/components/ui'
import { businessToken } from '@/data/cases'
import { CALL_SLOT_LABELS, useAdviceRequestStore } from '@/store/adviceRequestStore'
import { Panel } from './dashboard-sections'

/** Inbox for the SME-initiated door: clients who asked for advice themselves, with their preferred call time. */
export function SmeRequestsPanel({ book }: { book: ReadonlySet<string> }) {
  const byCase = useAdviceRequestStore((s) => s.byCase)
  const markSeen = useAdviceRequestStore((s) => s.markSeen)
  const list = Object.values(byCase)
    .filter((r) => book.has(r.caseId))
    .sort((a, b) => Number(a.seen) - Number(b.seen) || b.at.localeCompare(a.at))
  if (list.length === 0) return null
  return (
    <Panel title="Khách tự nhờ tư vấn" description="Khách gửi phân tích từ ứng dụng và chọn giờ gọi">
      <ul className="divide-y divide-border-subtle">
        {list.map((r) => (
          <li key={r.caseId} className="space-y-1.5 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold">{r.token || businessToken(r.caseId)}</span>
              <Badge variant="info">
                <MessageCircleQuestion aria-hidden className="size-3" /> Khách tự nhờ
              </Badge>
              {!r.seen ? <Badge variant="warning">Mới</Badge> : null}
            </div>
            <p className="text-sm">
              Gọi: <strong>{CALL_SLOT_LABELS[r.slot]}</strong>
            </p>
            <p className="text-xs text-fg-muted">Muốn hỏi: {r.topics.join(', ')}</p>
            {r.note ? <p className="text-xs italic text-fg-muted">"{r.note}"</p> : null}
            <Button asChild size="sm" variant="outline" className="mt-1">
              <Link to={`/app/cases/${r.caseId}`} onClick={() => markSeen(r.caseId)}>
                Xem phân tích <ArrowRight aria-hidden />
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
