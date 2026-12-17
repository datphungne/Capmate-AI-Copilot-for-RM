import { useMemo, useState, type ReactNode } from 'react'
import { Check, CircleHelp, Lock, Minus, X } from 'lucide-react'
import { FactChip, StatusBadge } from '@/components/shared'
import { ErrorState, Skeleton, Switch } from '@/components/ui'
import { BlurFade, BorderBeam } from '@/components/ui/magic'
import type { RuleResult, RuleState } from '@/engine'
import { vndShort } from '@/engine/text'
import { formatPct } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CashChart } from './cash-chart'
import { useDemoAnalyses, type DemoAnalysis } from './use-demo-analyses'

function Cell({ title, text, children, className, delay = 0, beam = false, top = false }: { title: string; text: string; children: ReactNode; className?: string; delay?: number; beam?: boolean; top?: boolean }) {
  return (
    <BlurFade inView delay={delay} className={cn('flex', className)}>
      <article className="group relative flex w-full flex-col gap-3 overflow-hidden rounded-card border border-border bg-elevated p-4 transition-[transform,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-border-strong motion-reduce:hover:translate-y-0 sm:p-5">
        {beam ? <BorderBeam size={120} duration={10} /> : null}
        <header>
          <h3 className="text-base font-semibold text-fg">{title}</h3>
          <p className="mt-1 text-sm text-fg-muted">{text}</p>
        </header>
        <div className={top ? '' : 'mt-auto'}>{children}</div>
      </article>
    </BlurFade>
  )
}

/* ------------------------------ forecast ------------------------------ */
function ForecastCell({ c }: { c: DemoAnalysis }) {
  const f = c.base.forecast
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span className="font-mono font-semibold text-fg">{c.token}</span>
        <span>
          Cần bù <span className="font-mono tabular-nums text-fg">{vndShort(f.nCeil)}</span>{' '}
          <FactChip fact={c.base.facts.get(f.factIds.N)} id={f.factIds.N}>fact_id</FactChip>
        </span>
        <span>
          Đệm <span className="font-mono tabular-nums text-fg">{vndShort(f.S)}</span>{' '}
          <FactChip fact={c.base.facts.get(f.factIds.S)} id={f.factIds.S}>fact_id</FactChip>
        </span>
      </div>
      <CashChart forecast={f} label={c.token} className="max-h-56" />
    </div>
  )
}

/* ------------------------------ consent ------------------------------ */
const CONSENT_SCOPES = [
  { id: 'bank', label: 'Sao kê ngân hàng', hint: 'Số dư và giao dịch tài khoản thanh toán' },
  { id: 'einv', label: 'Hóa đơn điện tử', hint: 'Công nợ phải thu, phải trả' },
  { id: 'cic', label: 'Tra cứu CIC', hint: 'Nhóm nợ và dư nợ hiện có' },
] as const

function ConsentCell() {
  const [on, setOn] = useState<Record<string, boolean>>({ bank: true, einv: true, cic: true })
  const [log, setLog] = useState<readonly string[]>([])
  const active = CONSENT_SCOPES.filter((s) => on[s.id]).length
  const toggle = (id: string, label: string, v: boolean) => {
    setOn((p) => ({ ...p, [id]: v }))
    setLog((l) => [`${v ? 'Đồng ý lại' : 'Thu hồi'}: ${label}`, ...l].slice(0, 4))
  }
  return (
    <div>
      <ul className="space-y-2">
        {CONSENT_SCOPES.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 rounded-input border border-border bg-panel px-3 py-2">
            <label htmlFor={`consent-${s.id}`} className="min-w-0 cursor-pointer">
              <span className="block text-sm font-medium text-fg">{s.label}</span>
              <span className="block truncate text-xs text-fg-subtle">{s.hint}</span>
            </label>
            <Switch id={`consent-${s.id}`} checked={on[s.id] ?? false} onCheckedChange={(v) => toggle(s.id, s.label, v)} />
          </li>
        ))}
      </ul>
      <p role="status" className={cn('mt-3 rounded-input px-3 py-2 text-xs', active === 3 ? 'bg-accent-soft text-accent-soft-fg' : 'bg-warning-soft text-warning')}>
        {active === 3
          ? 'Đã đồng ý cả 3 phạm vi. Bạn có thể thu hồi bất kỳ lúc nào.'
          : active === 0
            ? 'Đã thu hồi toàn bộ. Mọi phân tích dùng dữ liệu này dừng ngay.'
            : `Còn ${active}/3 phạm vi. Phần đã thu hồi được loại khỏi phân tích ngay.`}
      </p>
      <div className="mt-4">
        <p className="text-xs font-semibold text-fg">Nhật ký đồng ý</p>
        {log.length === 0 ? (
          <p className="mt-1 text-xs text-fg-subtle">Chưa có thay đổi. Bật tắt một phạm vi để ghi nhận.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {log.map((entry, i) => (
              <li key={`${entry}-${i}`} className="flex items-center gap-2 text-xs text-fg-muted">
                <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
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
  'N/A': { icon: Minus, cls: 'bg-sunken text-fg-subtle', label: 'Không áp dụng' },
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
    <div>
      <p className="mb-2 truncate text-xs text-fg-muted" title={product.name}>
        <span className="font-mono text-fg">{c.token}</span> · {product.name}
      </p>
      <div role="group" aria-label="Kết quả 10 điều kiện A01 đến A10" className="grid grid-cols-5 gap-1.5">
        {product.rules.map((r) => {
          const m = STATE_META[r.state]
          const Icon = m.icon
          return (
            <button
              key={r.rule}
              type="button"
              aria-pressed={shown?.rule === r.rule}
              aria-label={`${r.rule}: ${m.label}`}
              onClick={() => setPicked(r)}
              className={cn('flex flex-col items-center gap-0.5 rounded-input py-1.5 text-2xs font-semibold transition-shadow duration-150', m.cls, shown?.rule === r.rule && 'ring-2 ring-ring')}
            >
              <Icon className="size-3.5" aria-hidden />
              <span className="font-mono">{r.rule}</span>
            </button>
          )
        })}
      </div>
      {shown ? (
        <p className="mt-2 min-h-[2.5rem] text-xs text-fg-muted">
          <span className="font-mono font-semibold text-fg">{shown.rule}</span> · {shown.title}: {shown.reason}
        </p>
      ) : null}
    </div>
  )
}

/* ------------------------------ do not borrow ------------------------------ */
function LockCell({ c }: { c: DemoAnalysis }) {
  const a = c.base
  return (
    <div className="rounded-input border border-danger/40 bg-danger-soft/50 p-3">
      <div className="flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-full bg-danger-soft text-danger">
          <Lock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-fg">{c.token}</p>
          <StatusBadge kind="decision" value={a.decision} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <dt className="text-fg-subtle">Biên lợi nhuận ròng</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-danger">{formatPct(a.p08.marginGap)}</dd>
        </div>
        <div>
          <dt className="text-fg-subtle">Khoảng hụt cần bù</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-fg">{vndShort(a.forecast.nCeil)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-fg-muted">Chi phí hoạt động đang cao hơn lợi nhuận gộp. Vay thêm chỉ kéo dài khoảng hụt, nên CapMate khóa phương án vay dù có tài sản bảo đảm.</p>
      <p className="mt-2 flex flex-wrap items-center gap-1 text-2xs text-fg-subtle">
        Nguồn: <FactChip fact={a.facts.get(a.p08.factId)} id={a.p08.factId}>fact_id</FactChip>
      </p>
    </div>
  )
}

/* ------------------------------ provenance ------------------------------ */
function ProvenanceCell({ c }: { c: DemoAnalysis }) {
  const a = c.base
  const f = a.forecast
  return (
    <div className="rounded-input border border-border bg-panel p-3 text-sm leading-7 text-fg">
      Hồ sơ <span className="font-mono font-semibold">{c.token}</span> thấp nhất{' '}
      <span className="font-mono font-semibold tabular-nums">{vndShort(f.minB)}</span>{' '}
      <FactChip fact={a.facts.get(f.factIds.minB)} id={f.factIds.minB} /> vào tuần {f.minWeek}, cần bù{' '}
      <span className="font-mono font-semibold tabular-nums">{vndShort(f.nCeil)}</span>{' '}
      <FactChip fact={a.facts.get(f.factIds.N)} id={f.factIds.N} />.
      <p className="mt-2 text-xs text-fg-subtle">Bấm vào chip để xem giá trị, mức tin cậy và công thức.</p>
    </div>
  )
}

/* ------------------------------ document tiers ------------------------------ */
const TIERS = [
  { key: 'Tier A', short: 'A', title: 'Ngân hàng lấy trực tiếp', text: 'Sao kê, giao dịch và dư nợ lấy từ hệ thống. Dùng thẳng để tính phương án.', bar: 'bg-tier-a', chip: 'tier-a' },
  { key: 'Tier B', short: 'B', title: 'Đối chiếu chéo', text: 'Chứng từ khách tải lên và đã khớp với dữ liệu khác. Dùng khi RM xác nhận.', bar: 'bg-tier-b', chip: 'tier-b' },
  { key: 'Tier C', short: 'C', title: 'Chưa xác thực', text: 'Khách tự khai, chưa có nguồn đối chiếu. Phương án dựa vào đây chỉ ở mức có điều kiện.', bar: 'bg-tier-c', chip: 'tier-c' },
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
    <div>
      <p className="mb-2 text-xs text-fg-muted">
        Số liệu của <span className="font-mono text-fg">{c.token}</span> theo mức tin cậy
      </p>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
        {TIERS.map((t) => (
          <div key={t.key} className={t.bar} style={{ width: `${((counts[t.key] ?? 0) / total) * 100}%` }} />
        ))}
      </div>
      <div role="group" aria-label="Chọn mức tin cậy" className="mt-3 grid grid-cols-3 gap-2">
        {TIERS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={sel === t.key}
            onClick={() => setSel(t.key)}
            className={cn('rounded-input border px-2 py-1.5 text-left transition-colors duration-150', sel === t.key ? 'border-accent bg-accent-soft' : 'border-border bg-panel hover:border-border-strong')}
          >
            <span className="block text-2xs font-semibold text-fg-muted">{t.key}</span>
            <span className="font-mono text-sm font-semibold tabular-nums text-fg">{counts[t.key] ?? 0}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-fg-muted">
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
      <div role="status" aria-busy="true" aria-label="Đang tải" className="grid gap-4 lg:grid-cols-6">
        <Skeleton className="h-72 rounded-card lg:col-span-4" />
        <Skeleton className="h-72 rounded-card lg:col-span-2 lg:row-span-2 lg:h-full" />
        <Skeleton className="h-56 rounded-card lg:col-span-2" />
        <Skeleton className="h-56 rounded-card lg:col-span-2" />
      </div>
    )
  }
  const main = state.cases.find((x) => x.id === 'SME0001') ?? state.cases[0]
  const lock = state.cases.find((x) => x.id === 'SME0007') ?? state.cases[state.cases.length - 1]
  if (!main || !lock) return null
  return (
    <div className="grid gap-4 lg:grid-cols-6">
      <Cell className="lg:col-span-4" title="Dự báo tiền mặt 26 tuần" text="Thấy tuần cạn tiền nhất và khoảng cần bù trước khi khoản thanh toán đến hạn." beam>
        <ForecastCell c={main} />
      </Cell>
      <Cell top className="lg:col-span-2 lg:row-span-2" delay={0.05} title="Khách quyết định dữ liệu nào được dùng" text="Ba phạm vi đồng ý, bật hoặc thu hồi riêng từng phạm vi. Thử bật tắt bên dưới.">
        <ConsentCell />
      </Cell>
      <Cell className="lg:col-span-2" delay={0.05} title="Ma trận điều kiện" text="Mỗi phương án đi qua 10 điều kiện. Bấm một ô để xem lý do.">
        <EligibilityCell c={main} />
      </Cell>
      <Cell className="lg:col-span-2" delay={0.1} title="Biết khi nào không nên vay" text="Có tài sản bảo đảm chưa chắc là nên vay thêm.">
        <LockCell c={lock} />
      </Cell>
      <Cell className="lg:col-span-3" delay={0.05} title="Mỗi con số có nguồn gốc" text="Số liệu trong khuyến nghị gắn mã fact_id, mở ra là thấy công thức và mức tin cậy.">
        <ProvenanceCell c={main} />
      </Cell>
      <Cell className="lg:col-span-3" delay={0.1} title="Bằng chứng chia ba mức" text="Mức tin cậy quyết định phần nào được tính chắc, phần nào chỉ ở mức có điều kiện.">
        <TierCell c={main} />
      </Cell>
    </div>
  )
}
