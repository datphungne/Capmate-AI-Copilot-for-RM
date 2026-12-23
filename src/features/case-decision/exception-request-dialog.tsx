import { useMemo, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, toast } from '@/components/ui'
import { businessToken } from '@/data/cases'
import { findProduct } from '@/data/catalogue'
import type { CaseAnalysis } from '@/engine'
import { WhyDisabled } from '@/features/case/why-disabled'
import { usePermissions } from '@/hooks/usePermissions'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { isConsentActive, useConsentStore } from '@/store/consentStore'
import { exceptionRequest, exceptionRequestText } from './exception-request'

const NOTE_MAX = 600

function downloadText(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** The RM decides whether a client is worth it; CapMate only prepares the figures and the reasons. */
export function ExceptionRequestDialog({ analysis }: { analysis: CaseAnalysis }) {
  const { caseId } = analysis
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const consent = useConsentStore((s) => s.byCase[caseId])
  const { permissions, config } = usePermissions()
  const request = useMemo(() => {
    const productId = analysis.vpbankAlt?.plan?.productId
    return exceptionRequest(analysis, productId ? findProduct(productId)?.rateMin : undefined)
  }, [analysis])
  if (!request) return null

  const blocked = !permissions.canExportPack
    ? `${config?.shortLabel ?? 'Vai trò này'} không có quyền tải bộ hồ sơ.`
    : !isConsentActive(consent)
      ? 'Khách chưa đồng ý chia sẻ dữ liệu, hoặc đã thu hồi.'
      : null

  const save = () => {
    if (blocked) return
    downloadText(`de-nghi-ngoai-le-${caseId}.txt`, exceptionRequestText(caseId, request, note))
    useAuditStore.getState().append({
      actor: 'rm:RM_0412',
      actorKind: 'rm',
      action: 'PACK_EXPORTED',
      caseId,
      businessToken: businessToken(caseId),
      detail: `Tải bản nháp đề nghị ngoại lệ cho ${request.productId}`,
      traceId: newTraceId(),
      consentVersion: `consent-v${consent?.version ?? 0}`,
    })
    toast.success('Đã tải bản nháp', 'Bạn hoàn thiện rồi trình theo quy trình của ngân hàng.')
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FileText aria-hidden="true" /> Soạn đề nghị ngoại lệ
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto" data-testid="exception-request">
          <DialogHeader className="pr-6">
            <DialogTitle>Đề nghị ưu đãi ngoại lệ (bản nháp)</DialogTitle>
            <DialogDescription>
              Hồ sơ {caseId}, gói {request.productId}. Chỉ nên xin khi khách tốt và nguồn trả nợ rõ ràng.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            {request.blockers.length > 0 ? (
              <section className="rounded-md border border-warning bg-surface-sunken p-3" data-testid="exception-blockers">
                <h3 className="font-semibold">Cần làm rõ trước khi trình</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">{request.blockers.map((l) => <li key={l}>{l}</li>)}</ul>
              </section>
            ) : null}
            {request.sections.map((s) => (
              <section key={s.title}>
                <h3 className="font-semibold">{s.title}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              </section>
            ))}
            <div>
              <label htmlFor="exception-note" className="font-semibold">Lợi ích cho ngân hàng và lý do nên giữ khách</label>
              <textarea
                id="exception-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={NOTE_MAX}
                rows={3}
                placeholder="Ví dụ: tiền gửi, trả lương qua VPBank, bảo lãnh"
                className="mt-1 w-full rounded-md border border-border-strong bg-surface-raised p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
            <p className="text-fg-muted">CapMate chỉ soạn nháp. Cấp có thẩm quyền của VPBank quyết định.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Đóng</Button>
            <WhyDisabled reason={blocked}>
              <Button variant="accent" onClick={save} disabled={blocked !== null}>
                <Download aria-hidden="true" /> Tải bản nháp
              </Button>
            </WhyDisabled>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
