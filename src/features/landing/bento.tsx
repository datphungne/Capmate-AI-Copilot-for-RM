import { useMemo, useState, type ReactNode } from 'react'
import { Check, CircleHelp, Lock, Minus, X } from 'lucide-react'
import { FactChip, StatusBadge } from '@/components/shared'
import { ErrorState, Skeleton, Switch } from '@/components/ui'
import { BlurFade } from '@/components/ui/magic'
import type { RuleResult, RuleState } from '@/engine'
import { vndShort } from '@/engine/text'
import { formatPct } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CashChart, ChartLegend } from './cash-chart'
import { useDemoAnalyses, type DemoAnalysis } from './use-demo-analyses'

function Cell({ title, text, children, className, delay = 0 }: { title: string; text: string; children: ReactNode; className?: string; delay?: number }) {
  return (
    <BlurFade inView delay={delay} className={cn('flex', className)}>
      <article className="flex w-full flex-col gap-5 rounded-card border border-border-subtle bg-surface-raised p-5 sm:p-6">
        <header>
          <h3 className="text-lg font-semibold tracking-tight text-fg">{title}</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">{text}</p>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
      </article>
    </BlurFade>
  )
}

/* ------------------------------ forecast ------------------------------ */
function ForecastCell({ c }: { c: DemoAnalysis }) {
  const f = c.base.forecast
  return (
    <div className="flex flex-1 flex-col">
      <dl className="mb-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-input bg-surface-sunken px-3 py-2.5">
          <dt className="text-xs text-fg-muted">Số tiền cần chuẩn bị</dt>
          <dd className="mt-0.5 flex flex-wrap items-center gap-2">
            <span className="font-figure text-base font-semibold tabular-nums text-fg">{vndShort(f.nCeil)}</span>
            <FactChip fact={c.base.facts.get(f.factIds.N)} id={f.factIds.N}>Nguồn</FactChip>
          </dd>
        </div>
        <div className="rounded-input bg-surface-sunken px-3 py-2.5">
          <dt className="text-xs text-fg-muted">Mức an toàn nên giữ</dt>
          <dd className="mt-0.5 flex flex-wrap items-center gap-2">
            <span className="font-figure text-base font-semibold tabular-nums text-fg">{vndShort(f.S)}</span>
            <FactChip fact={c.base.facts.get(f.factIds.S)} id={f.factIds.S}>Nguồn</FactChip>
          </dd>
        </div>
      </dl>
      <CashChart forecast={f} label={c.token} className="max-h-60" />
      <ChartLegend className="mt-3" />
    </div>
  )
}

/* ------------------------------ consent ------------------------------ */
const CONSENT_SCOPES = [
  { id: 'bank', label: 'Sao kê ngân hàng', hint: 'Số dư và giao dịch tài khoản' },
  { id: 'einv', label: 'Hoá đơn điện tử', hint: 'Tiền khách nợ bạn, tiền bạn nợ nhà cung cấp' },
  { id: 'cic', label: 'Lịch sử vay nợ', hint: 'Các khoản vay hiện có (CIC)' },
] as const

function ConsentCell() {
  const [on, setOn] = useState<Record<string, boolean>>({ bank: true, einv: true, cic: true })
  const [log, setLog] = useState<readonly string[]>([])
  const active = CONSENT_SCOPES.filter((s) => on[s.id]).length
  const toggle = (id: string, label: string, v: boolean) => {
    setOn((p) => ({ ...p, [id]: v }))
    setLog((l) => [`${v ? 'Đồng ý lại' : 'Đã thu hồi'}: ${label}`, ...l].slice(0, 4))
  }
  return (
    <div className="flex flex-1 flex-col gap-3">
      <ul className="space-y-2">
        {CONSENT_SCOPES.map((s) => (
          <li key={s.id}>
            <label htmlFor={`consent-${s.id}`} className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-input border border-border-subtle px-3 py-2">
              <span className="min-w-0">
                <span className="block text-[15px] font-medium text-fg">{s.label}</span>
                <span className="block text-xs text-fg-muted">{s.hint}</span>
              </span>
              <Switch id={`consent-${s.id}`} checked={on[s.id] ?? false} onCheckedChange={(v) => toggle(s.id, s.label, v)} />
            </label>
          </li>
        ))}
      </ul>
      <p role="status" className={cn('rounded-input px-3 py-2 text-sm', active === 3 ? 'bg-accent-soft text-accent-soft-fg' : 'bg-warning-soft text-warning')}>
        {active === 3
          ? 'Bạn đang cho dùng cả 3 nguồn. Có thể thu hồi bất kỳ lúc nào.'
          : active === 0
            ? 'Đã thu hồi hết. Mọi phân tích dùng dữ liệu này dừng ngay.'
            : `Đang cho dùng ${active}/3 nguồn. Phần đã thu hồi bị loại khỏi phân tích ngay.`}
      </p>
      <div className="flex-1 rounded-input bg-surface-sunken px-3 py-3">
        <p className="text-xs font-semibold text-fg">Lịch sử thay đổi</p>
        {log.length === 0 ? (
          <p className="mt-1 text-sm text-fg-muted">Chưa có thay đổi. Hãy thử bật tắt một nguồn ở trên.</p>
        ) : (
          <ul className="mt-1.5 space-y-1.5">
            {log.map((entry, i) => (
              <li key={`${entry}-${i}`} className="flex items-center gap-2 text-sm text-fg-muted">
                <span className="size-1.5 shrink-0 rounded-full bg-fg-subtle" aria-hidden />
                {entry}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/* ------------------------------ eligibility ------------------------------ */
const STATE_META: Record<RuleState, { icon: typeof Check; cls: string; label: string }> = {
  PASS: { icon: Check, cls: 'bg-success-soft text-success', label: 'Đạt' },
  FAIL: { icon: X, cls: 'bg-danger-soft text-danger', label: 'Không đạt' },
  UNKNOWN: { icon: CircleHelp, cls: 'bg-warning-soft text-warning', label: 'Chưa đủ dữ liệu' },
  'N/A': { icon: Minus, cls: 'bg-surface-sunken text-fg-subtle', label: 'Không áp dụng' },
}

function ruleNo(rule: string): string {
  const n = Number(rule.replace(/\D/g, ''))
  return Number.isFinite(n) && n > 0 ? String(n) : rule
}

function EligibilityCell({ c }: { c: DemoAnalysis }) {
  const product = useMemo(() => {
    const pool = c.base.products.filter((p) => p.inScope)
    const mixed = pool.find((p) => p.rules.some((r) => r.state === 'FAIL') && p.rules.filter((r) => r.state === 'PASS').length >= 5)
    return mixed ?? c.base.ranking[0] ?? pool[0]
  }, [c])
  const [picked, setPicked] = useState<RuleResult | null>(null)
  if (!product) return null
  const shown = picked ?? product.block ?? product.rules[0] ?? null
  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-3 text-sm text-fg-muted">
        Sản phẩm: <span className="font-medium text-fg">{product.name}</span>
      </p>
      <div role="group" aria-label="Kết quả 10 điều kiện của sản phẩm" className="grid grid-cols-5 gap-2">
        {product.rules.map((r) => {
          const m = STATE_META[r.state]
          const Icon = m.icon
          return (
            <button
              key={r.rule}
              type="button"
              aria-pressed={shown?.rule === r.rule}
              aria-label={`Điều kiện ${ruleNo(r.rule)}: ${m.label}`}
              title={`${r.rule} · ${m.label}`}
              onClick={() => setPicked(r)}
              className={cn('flex h-11 flex-col items-center justify-center gap-0.5 rounded-input text-xs font-semibold transition-shadow duration-150', m.cls, shown?.rule === r.rule && 'ring-2 ring-ring')}
            >
              <Icon className="size-4" aria-hidden />
              <span className="font-figure tabular-nums">{ruleNo(r.rule)}</span>
            </button>
          )
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-label="Chú giải">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-success" aria-hidden />Đạt</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-danger" aria-hidden />Không đạt</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warning" aria-hidden />Chưa đủ dữ liệu</li>
      </ul>
      {shown ? (
        <p className="mt-auto rounded-input bg-surface-sunken px-3 py-2.5 text-sm text-fg-muted">
          <span className="font-semibold text-fg">Điều kiện {ruleNo(shown.rule)} · {shown.title}:</span> {shown.reason}
        </p>
      ) : null}
    </div>
  )
}

/* ------------------------------ do not borrow ------------------------------ */
function LockCell({ c }: { c: DemoAnalysis }) {
  const a = c.base
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
          <Lock className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-fg-muted">{c.token}</p>
          <StatusBadge kind="decision" value={a.decision} />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-input bg-surface-sunken px-3 py-2.5">
          <dt className="text-xs text-fg-muted">Lợi nhuận sau chi phí</dt>
          <dd className="mt-0.5 font-figure text-base font-semibold tabular-nums text-danger">{formatPct(a.p08.marginGap)}</dd>
        </div>
        <div className="rounded-input bg-surface-sunken px-3 py-2.5">
          <dt className="text-xs text-fg-muted">Khoảng thiếu cần bù</dt>
          <dd className="mt-0.5 font-figure text-base font-semibold tabular-nums text-fg">{vndShort(a.forecast.nCeil)}</dd>
        </div>
      </dl>
      <p className="text-sm text-fg-muted">Chi phí đang cao hơn lãi gộp. Vay thêm chỉ kéo dài khoảng thiếu nên CapMate không gợi ý vay, dù có tài sản bảo đảm.</p>
      <p className="mt-auto flex items-center gap-1.5 text-xs text-fg-subtle">
        Số liệu từ <FactChip fact={a.facts.get(a.p08.factId)} id={a.p08.factId}>Nguồn</FactChip>
      </p>
    </div>
  )
}

/* ------------------------------ provenance ------------------------------ */
function ProvenanceCell({ c }: { c: DemoAnalysis }) {
  const a = c.base
  const f = a.forecast
  return (
    <div className="flex flex-1 flex-col gap-3">
      <p className="rounded-input border border-border-subtle p-4 text-[15px] leading-8 text-fg">
        Doanh nghiệp <span className="font-mono font-semibold">{c.token}</span> sẽ có số dư thấp nhất{' '}
        <span className="font-figure font-semibold tabular-nums">{vndShort(f.minB)}</span>{' '}
        <FactChip fact={a.facts.get(f.factIds.minB)} id={f.factIds.minB}>Nguồn</FactChip> vào tuần {f.minWeek}, cần chuẩn bị{' '}
        <span className="font-figure font-semibold tabular-nums">{vndShort(f.nCeil)}</span>{' '}
        <FactChip fact={a.facts.get(f.factIds.N)} id={f.factIds.N}>Nguồn</FactChip>.
      </p>
      <p className="mt-auto text-sm text-fg-muted">Bấm “Nguồn” để xem giá trị, độ tin cậy và cách tính.</p>
    </div>
  )
}

/* ------------------------------ document tiers ------------------------------ */
const TIERS = [
  { key: 'Tier A', title: 'Ngân hàng tự lấy được', text: 'Sao kê, giao dịch và dư nợ lấy thẳng từ hệ thống. Dùng ngay để tính phương án.', bar: 'bg-tier-a' },
  { key: 'Tier B', title: 'Đã đối chiếu', text: 'Chứng từ bạn gửi và đã khớp với dữ liệu khác. Dùng khi chuyên viên xác nhận.', bar: 'bg-tier-b' },
  { key: 'Tier C', title: 'Bạn cần gửi thêm', text: 'Bạn tự khai, chưa có nguồn đối chiếu. Phương án dựa vào đây chỉ mang tính điều kiện.', bar: 'bg-tier-c' },
] as const

function TierCell({ c }: { c: DemoAnalysis }) {
  const [sel, setSel] = useState<(typeof TIERS)[number]['key']>('Tier A')
  const counts = useMemo(() => {
    const m: Record<string, number> = { 'Tier A': 0, 'Tier B': 0, 'Tier C': 0 }
    for (const f of c.base.facts.list()) m[f.source] = (m[f.source] ?? 0) + 1
    return m
  }, [c])
  const total = TIERS.reduce((n, t) => n + (counts[t.key] ?? 0), 0) || 1
  const active = TIERS.find((t) => t.key === sel) ?? TIERS[0]
  return (
    <div className="flex flex-1 flex-col">
      <p className="mb-2 text-sm text-fg-muted">Số liệu của <span className="font-mono text-fg">{c.token}</span> theo nguồn</p>
      <div className="flex h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
        {TIERS.map((t) => (
          <div key={t.key} className={t.bar} style={{ width: `${((counts[t.key] ?? 0) / total) * 100}%` }} />
        ))}
      </div>
      <div role="group" aria-label="Chọn nguồn số liệu" className="mt-3 grid grid-cols-3 gap-2">
        {TIERS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={sel === t.key}
            title={t.key}
            onClick={() => setSel(t.key)}
            className={cn('min-h-14 rounded-input border px-2 py-2 text-left transition-colors duration-150', sel === t.key ? 'border-accent bg-accent-soft' : 'border-border-subtle hover:border-border-strong')}
          >
            <span className="block text-xs leading-tight text-fg-muted">{t.title}</span>
            <span className="mt-0.5 block font-figure text-sm font-semibold tabular-nums text-fg">{counts[t.key] ?? 0}</span>
          </button>
        ))}
      </div>
      <p className="mt-auto pt-3 text-sm text-fg-muted">
        <strong className="font-semibold text-fg">{active.title}.</strong> {active.text}
      </p>
    </div>
  )
}

/* ------------------------------ grid ------------------------------ */
export function Bento() {
  const { state, retry } = useDemoAnalyses()
  if (state.status === 'error') return <ErrorState title="Không tải được số liệu minh họa" description={state.message} onRetry={retry} className="py-10" />
  if (state.status === 'loading') {
    return (
      <div role="status" aria-busy="true" aria-label="Đang tải" className="grid gap-4 lg:grid-cols-6 lg:gap-6">
        <Skeleton className="h-96 rounded-card lg:col-span-4" />
        <Skeleton className="h-96 rounded-card lg:col-span-2" />
        <Skeleton className="h-72 rounded-card lg:col-span-3" />
        <Skeleton className="h-72 rounded-card lg:col-span-3" />
      </div>
    )
  }
  const main = state.cases.find((x) => x.id === 'SME0001') ?? state.cases[0]
  const lock = state.cases.find((x) => x.id === 'SME0007') ?? state.cases[state.cases.length - 1]
  if (!main || !lock) return null
  return (
    <div className="grid gap-4 lg:grid-cols-6 lg:gap-6">
      <Cell className="lg:col-span-4" title="Biết trước tuần nào hết tiền" text="Xem số dư dự kiến 26 tuần tới và số tiền cần chuẩn bị, trước khi khoản phải trả đến hạn.">
        <ForecastCell c={main} />
      </Cell>
      <Cell className="lg:col-span-2" title="Bạn quyết định dữ liệu nào được dùng" text="Bật hoặc thu hồi từng nguồn dữ liệu. Thử bật tắt bên dưới.">
        <ConsentCell />
      </Cell>
      <Cell className="lg:col-span-3" title="Phương án nào bạn đủ điều kiện?" text="Mỗi phương án vay được kiểm tra qua 10 điều kiện. Bấm một ô để xem lý do.">
        <EligibilityCell c={main} />
      </Cell>
      <Cell className="lg:col-span-3" title="Có lúc không nên vay thêm" text="Có tài sản bảo đảm chưa chắc là nên vay. CapMate nói thẳng khi vay không giải quyết được vấn đề.">
        <LockCell c={lock} />
      </Cell>
      <Cell className="lg:col-span-3" title="Mỗi con số đều truy được nguồn" text="Số liệu trong khuyến nghị gắn với nguồn gốc và cách tính, không có con số tự nhiên xuất hiện.">
        <ProvenanceCell c={main} />
      </Cell>
      <Cell className="lg:col-span-3" title="Số liệu nào chắc, số nào cần kiểm" text="Số liệu chia theo độ tin cậy, phần nào ngân hàng tự lấy được, phần nào bạn cần gửi thêm.">
        <TierCell c={main} />
      </Cell>
    </div>
  )
}
