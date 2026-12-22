import { ArrowRight, Building2, CheckCircle2, KeyRound, Landmark, Map as MapIcon, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { CapLayer, CapacityMapModel } from './capacity-model'

const money = (n: number) => formatVnd(n, { compact: true })

type Audience = 'rm' | 'sme'

const LAYER: Readonly<Record<CapLayer, { title: Record<Audience, string>; sub: Record<Audience, string>; swatch: string; Icon: typeof CheckCircle2 }>> = {
  ready: {
    title: { rm: 'Sẵn sàng dùng', sme: 'Dùng được ngay' },
    sub: { rm: 'Số liệu ngân hàng', sme: 'Ngân hàng đã có số liệu' },
    swatch: 'bg-success',
    Icon: CheckCircle2,
  },
  proven: {
    title: { rm: 'Có bằng chứng', sme: 'Đã có giấy tờ chứng minh' },
    sub: { rm: 'Giấy tờ đã được RM xác nhận', sme: 'Đã được tính' },
    swatch: 'bg-info',
    Icon: Landmark,
  },
  unlock: {
    title: { rm: 'Thêm một bước là tính được', sme: 'Cần gửi thêm giấy tờ' },
    sub: { rm: 'Chưa tính vào', sme: 'Chưa được tính' },
    swatch: 'cap-hatch',
    Icon: KeyRound,
  },
}

function statusBadge(m: CapacityMapModel, audience: Audience, caution: boolean) {
  if (caution) return <Badge variant="danger">{audience === 'rm' ? 'Không nên vay' : 'Chưa nên vay lúc này'}</Badge>
  if (m.need <= 0) return <Badge variant="success">{audience === 'rm' ? 'Chưa cần vay' : 'Hiện chưa cần vay'}</Badge>
  if (m.firmCovers) return <Badge variant="success">Đủ nguồn cho nhu cầu</Badge>
  if (m.unlockCovers) return <Badge variant="info">{audience === 'rm' ? 'Đủ nếu làm thêm bước bên dưới' : 'Gửi thêm giấy tờ là đủ'}</Badge>
  return <Badge variant="warning">Nguồn hiện có chưa đủ</Badge>
}

export interface CapacityMapCardProps {
  model: CapacityMapModel
  audience?: Audience
  /** shown instead of the coverage line when borrowing is not advised (P08) */
  caution?: string | null
  className?: string
}

/**
 * One stacked bar, three layers, one marker for the need. Lengths share a single scale,
 * so "how far is the bar from the line" reads at a glance. Labels use text inks, swatches carry identity.
 */
export function CapacityMapCard({ model: m, audience = 'rm', caution, className }: CapacityMapCardProps) {
  const total = m.ready + m.proven + m.unlock
  const scale = Math.max(total, m.need, 1) * 1.04
  const w = (v: number) => `${(v / scale) * 100}%`
  const needPos = (m.need / scale) * 100
  const layers: CapLayer[] = ['ready', 'proven', 'unlock']
  const firm = m.ready + m.proven
  const gap = Math.max(0, m.need - firm)
  const sme = audience === 'sme'

  return (
    <section aria-labelledby={`cap-map-${audience}`} className={cn('space-y-5 rounded-xl border border-border-subtle bg-surface-raised p-5 shadow-md', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id={`cap-map-${audience}`} className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-secondary-soft text-secondary-soft-fg">
              <MapIcon className="size-4" />
            </span>
            {sme ? 'Bạn có thể lấy tiền từ đâu' : 'Có thể vay từ đâu'}
          </h2>
          <p className="max-w-2xl text-sm text-fg-muted">
            {sme
              ? 'Phần kẻ sọc chưa được tính. Gửi thêm giấy tờ là tính được.'
              : 'Mỗi nguồn chỉ tính một lần; đơn hàng chỉ tính phần chi phí thực hiện. Phần sọc là khoản cần thêm một bước mới tính được.'}
          </p>
        </div>
        {statusBadge(m, audience, !!caution)}
      </div>

      {total === 0 ? (
        <p className="rounded-lg bg-surface-sunken p-4 text-sm text-fg-muted">
          {sme ? 'Chưa có nguồn nào được ghi nhận. RM sẽ cùng bạn xem hạn mức, công nợ hay đơn hàng có thể dùng.' : 'Chưa có nguồn tài trợ nào. Hỏi khách về hạn mức, công nợ xác nhận hoặc đơn hàng đã ký.'}
        </p>
      ) : (
        <figure className="space-y-2">
          <div className="relative pt-7">
            {m.need > 0 ? (
              <div className="pointer-events-none absolute inset-y-0 z-10 flex flex-col items-center" style={{ left: `${needPos}%`, transform: 'translateX(-50%)' }}>
                <span className="whitespace-nowrap rounded-full bg-fg px-2 py-0.5 font-figure text-2xs font-semibold text-surface tabular-nums">Cần {money(m.need)}</span>
                <span className="mt-0.5 w-0.5 flex-1 rounded-full bg-fg" />
              </div>
            ) : null}
            <div className="flex h-11 overflow-hidden rounded-lg bg-surface-sunken" role="img" aria-label={`Sẵn sàng ${money(m.ready)}, có bằng chứng ${money(m.proven)}, mở khoá được ${money(m.unlock)}${m.need > 0 ? `, nhu cầu ${money(m.need)}` : ''}`}>
              {layers.map((l) => {
                const v = l === 'ready' ? m.ready : l === 'proven' ? m.proven : m.unlock
                if (v <= 0) return null
                return <div key={l} title={`${LAYER[l].title[audience]}: ${money(v)}`} className={cn('h-full [&:not(:first-child)]:border-l-2 [&:not(:first-child)]:border-surface-raised', LAYER[l].swatch)} style={{ width: w(v) }} />
              })}
            </div>
          </div>
          <figcaption className="text-sm">
            {caution ? (
              <span className="flex items-start gap-2 text-warning">
                <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                {caution}
              </span>
            ) : m.need <= 0 ? (
              <span className="text-fg-muted">{sme ? 'Bạn chưa cần vay. Các nguồn này là lưới an toàn khi cần.' : 'Khách chưa cần vay; các nguồn này là lưới an toàn.'}</span>
            ) : m.firmCovers ? (
              <span className="text-fg-muted">Phần đã chắc chắn ({money(firm)}) đã nhiều hơn số vốn cần, không phải tìm thêm nguồn.</span>
            ) : m.unlockCovers ? (
              <span className="text-fg-muted">Còn thiếu {money(gap)}. {sme ? 'Gửi thêm giấy tờ bên dưới là đủ.' : 'Làm các bước bên dưới là đủ.'}</span>
            ) : (
              <span className="text-fg-muted">Làm hết các bước vẫn thiếu {money(m.need - total)}. {sme ? 'RM sẽ gợi ý thêm cách không cần vay.' : 'Cân nhắc cách không cần vay hoặc tài sản bảo đảm.'}</span>
            )}
          </figcaption>
        </figure>
      )}

      <div className={cn('grid grid-cols-1 gap-3', !sme && 'md:grid-cols-3')}>
        {layers.map((l) => {
          const list = m.sources.filter((s) => s.layer === l)
          const v = l === 'ready' ? m.ready : l === 'proven' ? m.proven : m.unlock
          const meta = LAYER[l]
          return (
            <div key={l} className="space-y-2 rounded-lg border border-border-subtle bg-surface p-3">
              <div className="flex items-center gap-2">
                <span aria-hidden className={cn('size-3 shrink-0 rounded-sm', meta.swatch)} />
                <p className="text-sm font-semibold">{meta.title[audience]}</p>
                <p className="ml-auto font-figure text-sm font-semibold tabular-nums">{money(v)}</p>
              </div>
              <p className="text-2xs text-fg-muted">{meta.sub[audience]}</p>
              {list.length === 0 ? (
                <p className="text-xs text-fg-subtle">Chưa có khoản nào.</p>
              ) : (
                <ul className="space-y-1.5">
                  {list.map((s) => (
                    <li key={s.key} className="text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0">{s.label}</span>
                        <span className="shrink-0 font-figure text-xs tabular-nums text-fg-muted">{money(s.value)}</span>
                      </div>
                      {s.unlock ? (
                        <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-accent">
                          <ArrowRight aria-hidden className="size-3" /> {s.unlock}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>

      {m.collateral > 0 ? (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-sunken px-3 py-2 text-sm">
          <Building2 aria-hidden className="size-4 text-fg-muted" />
          <span className="font-medium">Tài sản bảo đảm: {m.collateralLabel}</span>
          <span className="font-figure tabular-nums">{money(m.collateral)}</span>
          <span className="text-xs text-fg-muted">{sme ? 'Dùng để bảo đảm khoản vay, không phải tiền mặt.' : 'Hỗ trợ bảo đảm, không cộng vào thanh nguồn tiền.'}</span>
        </p>
      ) : null}

      <p className="text-xs text-fg-subtle">{sme ? 'Đây là ước tính để bạn dễ hình dung, chưa phải hạn mức ngân hàng duyệt.' : 'Bản đồ bằng chứng, chưa phải hạn mức được duyệt; bộ phận tín dụng xét độc lập.'}</p>
    </section>
  )
}
