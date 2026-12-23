import { ArrowRight, Play } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FactChip } from '@/components/shared'
import type { ScanScope } from '@/data/scan-scope'
import { fmtDate } from '@/engine/dates'
import { formatBillion } from '@/lib/format'
import { aggFact } from './dashboard-kpis'
import { PRIORITIES, type PortfolioStats } from './dashboard-stats'

const nf = new Intl.NumberFormat('vi-VN')
const pct = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 0 })

/** Priority tones that keep ≥ 4.5:1 on the ink band. */
const PRIORITY_SHORT = { P1: 'Gấp', P2: 'Cần sớm', P3: 'Chưa gấp' } as const
const ON_DARK: Readonly<Record<'P1' | 'P2' | 'P3', string>> = { P1: '#fca5a5', P2: '#fcd34d', P3: '#cbd5e1' }

function HeroTile({ label, value, unit, children, fact }: { label: string; value: ReactNode; unit?: string; children?: ReactNode; fact?: ReactNode }) {
  return (
    <div className="hero-tile p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-white/75">{label}</p>
        {fact}
      </div>
      <p className="mt-1 font-figure whitespace-nowrap text-[2.125rem] font-bold leading-none tracking-tight text-white tabular-nums">
        {value}
        {unit ? <span className="ml-1.5 font-sans text-sm font-medium tracking-normal text-white/70">{unit}</span> : null}
      </p>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  )
}

function Bar({ parts, label }: { parts: readonly { key: string; value: number; color: string }[]; label: string }) {
  const total = Math.max(1, parts.reduce((s, p) => s + p.value, 0))
  return (
    <div role="img" aria-label={label} className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-white/10">
      {parts.map((p) => (p.value > 0 ? <span key={p.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} /> : null))}
    </div>
  )
}

function greeting(): string {
  const h = new Date().getHours()
  if (h < 11) return 'Chào buổi sáng'
  if (h < 14) return 'Chào buổi trưa'
  if (h < 18) return 'Chào buổi chiều'
  return 'Chào buổi tối'
}

interface HeroProps {
  name: string
  branch: string
  asof: string
  stats: PortfolioStats
  clients: number
  /** clients in the book who have not switched data sharing on; they are in no figure here */
  waiting: number
  scope: ScanScope
  hkdCount: number
  credit: boolean
}

export function DashboardHero({ name, branch, asof, stats, clients, waiting, scope, hkdCount, credit }: HeroProps) {
  const p1 = stats.countByPriority.P1
  const soon = stats.p1Due7
  const brief =
    soon === 0
      ? `Không khách nào phải trả trong 7 ngày tới. ${nf.format(stats.active.length)}/${nf.format(stats.scanned)} khách đã chia sẻ dữ liệu đang cần vốn, hãy xem các khách Cần sớm có hạn gần nhất.`
      : `${nf.format(soon)} khách gấp phải trả nhà cung cấp trong 7 ngày tới. Gọi họ trước, rồi xem và gửi ${credit ? 'các gói chờ xét duyệt' : 'các bản tư vấn đang chờ'}.`
  return (
    <section aria-labelledby="hero-title" className="hero-band rounded-2xl px-5 py-6 sm:px-8 sm:py-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-end">
        <div>
          <p className="text-sm font-medium text-[#a7f3d0]">
            {branch} · số liệu lúc 06:00 ngày {fmtDate(asof)}{' '}
            <span className="ml-1 rounded-full border border-white/25 px-2 py-0.5 text-xs font-medium text-white/85">Mô phỏng</span>
          </p>
          <h1 id="hero-title" className="mt-3 text-3xl font-bold leading-tight tracking-tight text-white sm:text-[2.75rem]">
            {greeting()}, {name}
          </h1>
          <p className="mt-3 max-w-xl text-lg leading-relaxed text-white/85">{brief}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              to="/app/queue?priority=P1&sort=slack"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#34d399] px-4 text-sm font-semibold text-[#022c22] shadow-[0_8px_24px_-10px_rgb(52_211_153/0.8)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#6ee7b7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a7f3d0]"
            >
              <Play aria-hidden className="size-4" />
              Xem {nf.format(p1)} khách gấp
            </Link>
            <a
              href="#danh-muc"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/20 px-4 text-sm font-medium text-white transition-colors duration-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
            >
              Toàn bộ {nf.format(clients)} khách của tôi
              <ArrowRight aria-hidden className="size-4" />
            </a>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <HeroTile
            label="Gấp trong 7 ngày"
            value={nf.format(soon)}
            unit="khách"
            fact={<FactChip fact={aggFact('p1_due_7d', 'Khách gấp, phải trả trong 7 ngày', soon, 'đếm P1 với slack_days ≤ 7')} className="border-white/15 bg-white/10 text-white/80 hover:text-white">ƒ</FactChip>}
          >
            <p className="text-2xs text-white/70">
              {stats.p1Buckets
                .filter((b) => b.count > 0)
                .map((b) => `${b.label}: ${b.count}`)
                .join(' · ') || 'Không có ca gấp'}
            </p>
          </HeroTile>
          <HeroTile
            label="Tổng vốn khách cần"
            value={formatBillion(stats.needTotal, 1)}
            fact={<FactChip fact={aggFact('need_total', 'Tổng N của khách trong danh mục', stats.needTotal, 'Σ N theo danh mục RM', 'VND')} className="border-white/15 bg-white/10 text-white/80 hover:text-white">ƒ</FactChip>}
          >
            <Bar
              label={PRIORITIES.map((p) => `${p} ${formatBillion(stats.needByPriority[p], 1)}`).join(', ')}
              parts={PRIORITIES.map((p) => ({ key: p, value: stats.needByPriority[p], color: ON_DARK[p] }))}
            />
            <p className="mt-1.5 flex gap-2 text-2xs text-white/70">
              {PRIORITIES.map((p) => (
                <span key={p} className="inline-flex items-center gap-1">
                  <span aria-hidden className="size-1.5 rounded-full" style={{ background: ON_DARK[p] }} />
                  {PRIORITY_SHORT[p]}
                </span>
              ))}
            </p>
          </HeroTile>
          <HeroTile
            label="Hạn mức chưa dùng"
            value={formatBillion(stats.freeLimitActive, 1)}
            fact={<FactChip fact={aggFact('free_limit', 'Hạn mức chưa dùng của khách cần vốn', stats.freeLimitActive, 'Σ unutilized_credit_limit_vnd, N > 0', 'VND')} className="border-white/15 bg-white/10 text-white/80 hover:text-white">ƒ</FactChip>}
          >
            <Bar label={`Bù được ${pct.format(stats.limitCoverage)} nhu cầu`} parts={[{ key: 'c', value: stats.limitCoverage, color: '#6ee7b7' }, { key: 'r', value: Math.max(0, 1 - stats.limitCoverage), color: 'transparent' }]} />
            <p className="mt-1.5 text-2xs text-white/70">Bù được {pct.format(stats.limitCoverage)} số vốn cần, nên dùng trước</p>
          </HeroTile>
        </div>
      </div>
      <p className="mt-6 border-t border-white/10 pt-4 text-sm text-white/70">
        Bạn phụ trách {nf.format(clients)} khách{hkdCount > 0 ? `, gồm ${hkdCount} hộ kinh doanh` : ''}.
        {waiting > 0 ? ` ${waiting} khách chưa chia sẻ dữ liệu nên chưa được phân tích và không nằm trong các số trên.` : ''} Phạm vi quét mỗi sáng: {nf.format(scope.vpbank + scope.market)} hồ sơ, gồm {nf.format(scope.vpbank)} khách VPBank và{' '}
        {nf.format(scope.market)} khách thị trường bạn đã nhận.
      </p>
    </section>
  )
}
