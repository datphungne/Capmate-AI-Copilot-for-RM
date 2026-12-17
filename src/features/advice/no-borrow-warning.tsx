import { AlertTriangle } from 'lucide-react'
import type { CaseAnalysis } from '@/engine'
import { toVnd } from '@/engine/units'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'

const COL_LABEL: Readonly<Record<string, string>> = {
  bat_dong_san: 'bất động sản',
  may_moc: 'máy móc thiết bị',
  kho_nong_san: 'kho nông sản',
  dat_nong_nghiep: 'đất nông nghiệp',
  hang_ton: 'hàng tồn kho',
}

const money = (n: number) => formatVnd(n, { compact: true })

/**
 * "Không nên vay", said plainly (product direction: explain the no, BRD principle 6).
 * When the client has collateral, name what is at stake: a loan that only funds losses
 * can cost the client the asset pledged for it.
 */
export function NoBorrowWarning({ analysis, className }: { analysis: Pick<CaseAnalysis, 'sme' | 'forecast' | 'p08' | 'decision'>; className?: string }) {
  if (analysis.decision !== 'DO_NOT_BORROW') return null
  const { sme, forecast: f } = analysis
  const col = sme.col !== 'khong' && sme.colv > 0 ? COL_LABEL[sme.col] ?? sme.col : null
  const need = f.nCeil > 0 ? f.nCeil : f.N
  return (
    <div role="note" className={cn('flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft p-4 text-sm', className)}>
      <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="space-y-1">
        <p className="font-semibold text-danger">Không nên vay: tiền vay lúc này chỉ dùng để bù lỗ.</p>
        <p>
          Chi phí đang cao hơn lãi gộp, nên {need > 0 ? `khoản ${money(need)}` : 'khoản vay'} sẽ tiêu hết mà không tạo ra tiền để trả.
          {col ? ` Khách đang có ${col} trị giá ${money(toVnd(sme.colv))}; nếu đem thế chấp và không trả được, khách có thể mất tài sản này.` : ' Nợ sẽ chồng thêm lên phần lỗ.'}
        </p>
        <p className="text-fg-muted">Hãy nói thẳng với khách điều này, rồi cùng khách cải thiện lãi trước khi tính lại.</p>
      </div>
    </div>
  )
}
