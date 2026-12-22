import { CheckCircle2, CloudDownload, FileCheck2, Landmark, PenLine, Sparkles, Upload } from 'lucide-react'
import { Badge } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { DocMap, DocSource } from './doc-map'

type Audience = 'rm' | 'sme'

const SOURCE: Readonly<Record<DocSource, { text: Record<Audience, string>; Icon: typeof CheckCircle2; cls: string; bank: boolean }>> = {
  bank_has: { text: { rm: 'VPBank đã có', sme: 'Ngân hàng đã có' }, Icon: Landmark, cls: 'text-success', bank: true },
  bank_fetch: { text: { rm: 'Ngân hàng tự lấy', sme: 'Ngân hàng tự lấy' }, Icon: CloudDownload, cls: 'text-info', bank: true },
  client_done: { text: { rm: 'Khách đã gửi', sme: 'Bạn đã gửi' }, Icon: FileCheck2, cls: 'text-fg-muted', bank: false },
  client_todo: { text: { rm: 'Khách cần nộp', sme: 'Bạn cần gửi' }, Icon: Upload, cls: 'text-warning', bank: false },
  client_sign: { text: { rm: 'Khách ký 1 chạm', sme: 'Ký 1 chạm' }, Icon: PenLine, cls: 'text-accent', bank: false },
}

export interface DocMapCardProps {
  map: DocMap
  audience?: Audience
  className?: string
}

/** Five Thông tư 39 pillars, each split into "the bank already has it" and "the client sends it". */
export function DocMapCard({ map, audience = 'rm', className }: DocMapCardProps) {
  const sme = audience === 'sme'
  const todo = map.clientTodo.length
  const total = map.bankCount + todo + map.clientDone
  const bankShare = total > 0 ? map.bankCount / total : 0
  const doneShare = total > 0 ? map.clientDone / total : 0
  const id = `doc-map-${audience}`

  return (
    <section aria-labelledby={id} className={cn('space-y-5 rounded-xl border border-border-subtle bg-surface-raised p-5 shadow-md', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id={id} className="text-lg font-semibold tracking-tight">
            {sme ? 'Ngân hàng đã có gì, bạn cần gửi gì' : 'Hồ sơ: ngân hàng đã có gì, khách cần nộp gì'}
          </h2>
          <p className="max-w-2xl text-sm text-fg-muted">
            {map.existing
              ? sme
                ? 'Bạn đã là khách VPBank, nên những gì ngân hàng đang giữ sẽ không hỏi lại.'
                : 'Khách hiện hữu: không hỏi lại những gì VPBank đang giữ (KYC, sao kê, lịch nợ, tài sản đang bảo đảm).'
              : sme
                ? 'Khi bạn bật chia sẻ dữ liệu, ngân hàng tự lấy sao kê, hoá đơn điện tử và lịch sử tín dụng. Bạn không phải tải lên.'
                : 'Khách mới: ngân hàng lấy qua kết nối chia sẻ (sao kê, hoá đơn điện tử, CIC) và tự tra đăng ký kinh doanh.'}
          </p>
        </div>
        <Badge variant={map.existing ? 'success' : 'info'}>{map.existing ? 'Khách hiện hữu' : 'Khách mới'}</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <div className="flex gap-6">
          <div>
            <p className="font-figure text-3xl font-semibold tabular-nums text-success">{map.bankCount}</p>
            <p className="text-xs text-fg-muted">{sme ? 'mục ngân hàng lo' : 'mục ngân hàng lo'}</p>
          </div>
          <div>
            <p className={cn('font-figure text-3xl font-semibold tabular-nums', todo > 0 ? 'text-warning' : 'text-success')}>{todo}</p>
            <p className="text-xs text-fg-muted">{sme ? 'mục bạn cần làm' : 'mục khách cần làm'}</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-sunken" role="img" aria-label={`${map.bankCount} mục ngân hàng lo, ${map.clientDone} mục đã gửi, ${todo} mục còn lại`}>
            <div className="h-full bg-success" style={{ width: `${bankShare * 100}%` }} />
            <div className="h-full border-l-2 border-surface-raised bg-success/45" style={{ width: `${doneShare * 100}%` }} />
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-muted">
            <span className="flex items-center gap-1"><span aria-hidden className="size-2 rounded-sm bg-success" /> Ngân hàng lo</span>
            <span className="flex items-center gap-1"><span aria-hidden className="size-2 rounded-sm bg-success/45" /> Đã gửi</span>
            <span className="flex items-center gap-1"><span aria-hidden className="size-2 rounded-sm bg-surface-sunken ring-1 ring-border-subtle" /> Còn lại</span>
          </p>
        </div>
      </div>

      {map.rescued.length > 0 ? (
        <p className="flex items-start gap-2 rounded-lg border border-info-line bg-info-soft px-3 py-2 text-sm">
          <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
          <span>
            {sme ? 'Tin vui: ' : 'Đừng hỏi khách: '}
            <strong>{map.rescued.map((r) => r.label).join(', ')}</strong>{' '}
            {sme ? 'ngân hàng tự lấy được, bạn không cần gửi.' : `đang báo thiếu nhưng ngân hàng tự lấy được. Khách chỉ cần làm ${todo} mục.`}
          </span>
        </p>
      ) : null}

      <ol className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', !sme && 'xl:grid-cols-5')}>
        {map.pillars.map((p) => (
          <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-3">
            <div>
              <p className="text-2xs font-semibold uppercase tracking-[0.12em] text-fg-subtle">
                {p.id} · {p.name}
              </p>
              <p className="text-sm font-semibold">{p.question}?</p>
            </div>
            {p.items.length === 0 ? (
              <p className="text-xs text-fg-subtle">{sme ? 'Không cần cho trường hợp của bạn.' : 'Không áp dụng cho khách này.'}</p>
            ) : (
              <ul className="space-y-2">
                {p.items.map((i) => {
                  const s = SOURCE[i.source]
                  return (
                    <li key={i.key} className={cn('flex items-start gap-2 rounded-md px-1.5 py-1', !s.bank && i.source !== 'client_done' && 'bg-warning-soft/50')}>
                      <s.Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', s.cls)} />
                      <span className="min-w-0 text-sm leading-snug">
                        {i.label}
                        <span className={cn('block text-2xs font-semibold', s.cls)}>{s.text[audience]}</span>
                        <span className="block text-xs text-fg-muted">{i.hint}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
