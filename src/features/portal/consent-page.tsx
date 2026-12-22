import { useMemo, useState } from 'react'
import { Eye, EyeOff, History, OctagonAlert } from 'lucide-react'
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Label,
  Switch,
  toast,
} from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { CONSENT_SCOPES, emptyConsent, isConsentActive, useConsentStore } from '@/store/consentStore'
import type { ConsentScope } from '@/store/consentStore'
import type { PortalProfile } from './portal-data'
import { PLAIN_SCOPE, formatIctTimestamp } from './portal-data'
import { Helper, QuietAdvisory, ReadOnlyBanner, ScopeStatusBadge } from './portal-ui'

const SCOPE_EXPLAIN: Readonly<Record<ConsentScope, { use: string; not: string }>> = {
  bank_statements: {
    use: 'xem tiền vào và tiền ra trên tài khoản để dự báo dòng tiền của bạn trong 26 tuần tới.',
    not: 'đọc tên người chuyển, số tài khoản của họ hay nội dung chuyển khoản.',
  },
  e_invoices: {
    use: 'biết ngày, số tiền và tình trạng thanh toán của hoá đơn để đoán khi nào khách trả tiền.',
    not: 'đọc tên khách hàng, mã số thuế hay địa chỉ trên hoá đơn.',
  },
  cic: {
    use: 'kiểm tra bạn có nợ quá hạn không, để biết gói vay nào phù hợp.',
    not: 'đọc họ tên, số giấy tờ hay chi tiết từng khoản vay ở nơi khác.',
  },
}

type RevokeTarget = { kind: 'scope'; scope: ConsentScope } | { kind: 'all' } | null

interface HaltResult {
  at: string
  target: string
  draftInvalidated: boolean
}

/** Audit details are written for staff; show them in everyday words. */
function plainDetail(detail: string): string {
  return detail
    .replace(/bank_statements/g, PLAIN_SCOPE.bank_statements)
    .replace(/e_invoices/g, PLAIN_SCOPE.e_invoices)
    .replace(/\bcic\b/g, PLAIN_SCOPE.cic)
    .replace(/\s*\(consent-v\d+\)/, '')
    .replace(/^Đồng ý phạm vi:/, 'Bạn bật:')
    .replace(/^Thu hồi đồng ý phạm vi/, 'Bạn tắt')
}

export function ConsentPage({ profile }: { profile: PortalProfile }) {
  const id = profile.id
  const record = useConsentStore((s) => s.byCase[id]) ?? emptyConsent(id)
  const grant = useConsentStore((s) => s.grant)
  const revoke = useConsentStore((s) => s.revoke)
  const entries = useAuditStore((s) => s.entries)
  const { permissions, config } = usePermissions()
  const readOnly = !permissions.canManageConsent
  const [target, setTarget] = useState<RevokeTarget>(null)
  const [halt, setHalt] = useState<HaltResult | null>(null)

  const active = isConsentActive(record)
  const anyActive = CONSENT_SCOPES.some((s) => record.scopes[s] === 'ACTIVE')
  const onCount = CONSENT_SCOPES.filter((s) => record.scopes[s] === 'ACTIVE').length

  const history = useMemo(
    () => entries.filter((e) => e.caseId === id && (e.action === 'CONSENT_GRANTED' || e.action === 'CONSENT_REVOKED')).slice().reverse(),
    [entries, id],
  )

  function confirmRevoke() {
    if (!target) return
    const label = target.kind === 'all' ? 'cả 3 quyền' : PLAIN_SCOPE[target.scope]
    if (target.kind === 'all') revoke(id)
    else revoke(id, target.scope)
    const invalidated = useCaseStore.getState().get(id).state === 'REVOKED'
    const at = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)
    setHalt({ at: `${at}+07:00`, target: label, draftInvalidated: invalidated })
    toast.warning('Đã tắt ngay', `Chúng tôi không còn xem ${label} của bạn.`)
    setTarget(null)
  }

  function onToggle(scope: ConsentScope, next: boolean) {
    if (next) {
      grant(id, [scope])
      toast.success('Đã bật', `${PLAIN_SCOPE[scope]} đang được phép.`)
    } else {
      setTarget({ kind: 'scope', scope })
    }
  }

  function grantAll() {
    grant(id)
    setHalt(null)
    toast.success('Đã bật cả 3 quyền', 'Chuyên viên có thể tiếp tục dự báo dòng tiền cho bạn.')
  }

  const targetName = target?.kind === 'all' ? 'cả 3 quyền' : target?.kind === 'scope' ? `“${PLAIN_SCOPE[target.scope]}”` : ''

  return (
    <div className="space-y-6">
      {readOnly ? <ReadOnlyBanner action="thay đổi quyền chia sẻ" role={config?.shortLabel} /> : null}

      <div className="space-y-1">
        <h2 className="text-xl font-semibold leading-snug tracking-tight sm:text-2xl">Bạn quyết định ngân hàng được xem những gì.</h2>
        <p className="text-base leading-relaxed text-fg-muted">Bạn có thể tắt bất cứ lúc nào. Đang bật {onCount}/3 quyền.</p>
      </div>

      {halt ? (
        <div role="alert" className="flex items-start gap-3 rounded-card border border-danger-line bg-danger-soft p-4 text-[15px] leading-relaxed text-fg">
          <OctagonAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-danger">Đã tắt {halt.target} lúc {formatIctTimestamp(halt.at)}</p>
            <p>Chúng tôi đã ngừng xem dữ liệu này.</p>
            <p>
              {halt.draftInvalidated
                ? 'Lời khuyên đang soạn (chưa gửi cho bạn) đã bị huỷ. Chuyên viên sẽ không dùng nó nữa.'
                : 'Lời khuyên đã gửi trước đó vẫn được giữ lại, nhưng sẽ không được cập nhật thêm.'}
            </p>
          </div>
        </div>
      ) : null}

      <ul className="space-y-4">
        {CONSENT_SCOPES.map((scope) => {
          const status = record.scopes[scope]
          const info = SCOPE_EXPLAIN[scope]
          const on = status === 'ACTIVE'
          const descId = `scope-${scope}-desc`
          return (
            <li key={scope}>
              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <Label htmlFor={`switch-${scope}`} className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col items-start justify-center gap-1">
                    <span className="text-lg font-semibold leading-snug tracking-tight">{PLAIN_SCOPE[scope]}</span>
                    <ScopeStatusBadge status={status} />
                  </Label>
                  <Switch
                    id={`switch-${scope}`}
                    aria-describedby={descId}
                    checked={on}
                    disabled={readOnly}
                    onCheckedChange={(v) => onToggle(scope, v)}
                    className="relative mt-2 after:absolute after:-inset-3 after:content-['']"
                  />
                </div>
                <div id={descId} className="mt-3 space-y-2 text-[15px] leading-relaxed">
                  <p>
                    <span className="font-semibold">Chúng tôi dùng để </span>
                    {info.use}
                  </p>
                  <p className="text-fg-muted">
                    <span className="font-semibold text-fg">Chúng tôi không </span>
                    {info.not}
                  </p>
                </div>
              </Card>
            </li>
          )
        })}
      </ul>

      <div className="space-y-2">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button size="lg" onClick={grantAll} disabled={active || readOnly} className="w-full sm:w-auto">
            Bật cả 3 quyền
          </Button>
          <Button size="lg" variant="outline" onClick={() => setTarget({ kind: 'all' })} disabled={!anyActive || readOnly} className="w-full sm:w-auto">
            Tắt tất cả
          </Button>
        </div>
        <Helper>Bạn có thể đổi ý bất cứ lúc nào. Chưa phải cam kết vay.</Helper>
      </div>

      <Card variant="deep" className="flex items-start gap-3 p-5">
        <EyeOff className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="space-y-1 text-[15px] leading-relaxed">
          <p className="text-base font-semibold">Thông tin của bạn được che</p>
          <p>
            Tên doanh nghiệp, mã số thuế, số tài khoản và số điện thoại được thay bằng một mã trước khi phân tích. Hồ sơ này hiện là{' '}
            <code className="rounded-sm bg-surface-raised px-1.5 py-0.5 font-mono text-sm">{profile.token}</code>.
          </p>
        </div>
      </Card>

      <section className="space-y-3" aria-labelledby="consent-history">
        <h2 id="consent-history" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <History className="size-5 text-fg-muted" aria-hidden="true" />
          Lịch sử bật và tắt
        </h2>
        {history.length === 0 ? (
          <EmptyState
            icon={Eye}
            title="Chưa có thay đổi nào"
            description="Mỗi lần bạn bật hoặc tắt quyền, chúng tôi sẽ ghi lại ở đây."
            actionLabel={readOnly ? undefined : 'Bật cả 3 quyền'}
            onAction={readOnly ? undefined : grantAll}
            className="py-8"
          />
        ) : (
          <ol className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface-raised">
            {history.map((e) => (
              <li key={e.seq} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{e.action === 'CONSENT_GRANTED' ? 'Bạn đã bật' : 'Bạn đã tắt'}</p>
                  <p className="text-sm leading-normal text-fg-muted">{plainDetail(e.detail)}</p>
                </div>
                <p className="shrink-0 text-sm tabular-nums text-fg-muted">{formatIctTimestamp(e.ts)}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <QuietAdvisory />

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tắt {targetName}?</DialogTitle>
            <DialogDescription className="text-base leading-relaxed">
              Chúng tôi sẽ ngừng xem dữ liệu này ngay. Lời khuyên đang soạn mà chưa gửi cho bạn sẽ bị huỷ. Lời khuyên đã gửi vẫn được giữ lại. Bạn có thể bật lại bất cứ lúc nào.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button size="lg">Giữ nguyên</Button>
            </DialogClose>
            <Button variant="outline" size="lg" onClick={confirmRevoke}>
              Tắt ngay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
