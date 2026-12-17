import { useMemo, useState } from 'react'
import { History, OctagonAlert, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
import { AdvisoryNotice } from '@/components/shared'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { CONSENT_SCOPES, SCOPE_LABELS, emptyConsent, isConsentActive, isConsentRevoked, useConsentStore } from '@/store/consentStore'
import type { ConsentScope } from '@/store/consentStore'
import type { PortalProfile } from './portal-data'
import { formatIctTimestamp } from './portal-data'
import { ReadOnlyBanner, ScopeStatusBadge } from './portal-ui'

const SCOPE_EXPLAIN: Readonly<Record<ConsentScope, { reads: string; notRead: string }>> = {
  bank_statements: {
    reads: 'Số tiền vào và ra trên tài khoản thanh toán để dựng dòng tiền 26 tuần.',
    notRead: 'Không đọc tên người chuyển, số tài khoản đối ứng hay nội dung chuyển khoản.',
  },
  e_invoices: {
    reads: 'Ngày, số tiền và tình trạng thanh toán của hoá đơn điện tử để biết khi nào khách trả tiền.',
    notRead: 'Không đọc tên khách hàng, mã số thuế hay địa chỉ trên hoá đơn.',
  },
  cic: {
    reads: 'Nhóm nợ CIC (1 đến 5) và cờ nợ quá hạn để kiểm tra điều kiện của từng gói.',
    notRead: 'Không đọc họ tên, số giấy tờ hay chi tiết từng khoản vay ở tổ chức khác.',
  },
}

type RevokeTarget = { kind: 'scope'; scope: ConsentScope } | { kind: 'all' } | null

interface HaltResult {
  at: string
  target: string
  draftInvalidated: boolean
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
  const revoked = isConsentRevoked(record)
  const anyActive = CONSENT_SCOPES.some((s) => record.scopes[s] === 'ACTIVE')

  const history = useMemo(
    () => entries.filter((e) => e.caseId === id && (e.action === 'CONSENT_GRANTED' || e.action === 'CONSENT_REVOKED')).slice().reverse(),
    [entries, id],
  )

  function confirmRevoke() {
    if (!target) return
    const label = target.kind === 'all' ? 'cả 3 phạm vi' : SCOPE_LABELS[target.scope]
    if (target.kind === 'all') revoke(id)
    else revoke(id, target.scope)
    const invalidated = useCaseStore.getState().get(id).state === 'REVOKED'
    const at = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)
    setHalt({ at: `${at}+07:00`, target: label, draftInvalidated: invalidated })
    toast.warning('Đã dừng ngay', `Hệ thống không còn đọc ${label} của bạn.`)
    setTarget(null)
  }

  function onToggle(scope: ConsentScope, next: boolean) {
    if (next) {
      grant(id, [scope])
      toast.success('Đã cấp đồng ý', `${SCOPE_LABELS[scope]} đang được phép.`)
    } else {
      setTarget({ kind: 'scope', scope })
    }
  }

  function grantAll() {
    grant(id)
    setHalt(null)
    toast.success('Đã cấp đồng ý đủ 3 phạm vi', 'RM có thể tiếp tục phân tích dòng tiền cho bạn.')
  }

  return (
    <div className="space-y-6">
      {readOnly ? <ReadOnlyBanner action="thay đổi đồng ý" role={config?.shortLabel} /> : null}
      {halt ? (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-danger bg-danger-soft p-4 text-base text-fg">
          <OctagonAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-danger">Đã dừng ngay lúc {formatIctTimestamp(halt.at)}</p>
            <p>Phạm vi đã thu hồi: {halt.target}. Mọi truy vấn dữ liệu mới đã dừng.</p>
            <p>
              {halt.draftInvalidated
                ? 'Bản nháp chưa gửi cho bạn đã bị vô hiệu. RM sẽ không dùng nó nữa.'
                : 'Gợi ý đã gửi trước đó vẫn được giữ như một bản ghi, nhưng sẽ không được cập nhật thêm.'}
            </p>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-xl">
              <ShieldCheck className="size-5 text-secondary" aria-hidden="true" />
              Đồng ý chia sẻ dữ liệu
            </CardTitle>
            <Badge variant={active ? 'success' : revoked ? 'danger' : 'neutral'} className="text-sm">
              {active ? 'Đủ 3 phạm vi' : revoked ? 'Có phạm vi đã thu hồi' : 'Chưa đủ đồng ý'}
            </Badge>
          </div>
          <CardDescription className="text-base">
            Bạn quyết định hệ thống được đọc gì. Chưa đồng ý thì hệ thống không đọc dữ liệu nào. Phiên bản hiện tại: consent-v{record.version}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-3">
            {CONSENT_SCOPES.map((scope) => {
              const status = record.scopes[scope]
              const info = SCOPE_EXPLAIN[scope]
              const labelId = `scope-${scope}-label`
              const descId = `scope-${scope}-desc`
              return (
                <li key={scope} className="rounded-lg border border-border-subtle bg-surface-raised p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <Label id={labelId} htmlFor={`switch-${scope}`} className="text-lg font-semibold">
                        {SCOPE_LABELS[scope]}
                      </Label>
                      <div>
                        <ScopeStatusBadge status={status} />
                      </div>
                    </div>
                    <Switch
                      id={`switch-${scope}`}
                      aria-labelledby={labelId}
                      aria-describedby={descId}
                      checked={status === 'ACTIVE'}
                      disabled={readOnly}
                      onCheckedChange={(v) => onToggle(scope, v)}
                    />
                  </div>
                  <div id={descId} className="mt-3 space-y-1 text-base">
                    <p>
                      <span className="font-semibold">Hệ thống đọc: </span>
                      {info.reads}
                    </p>
                    <p className="text-fg-muted">{info.notRead}</p>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" variant="accent" onClick={grantAll} disabled={active || readOnly}>
              Cho phép cả 3 phạm vi
            </Button>
            <Button size="lg" variant="danger" onClick={() => setTarget({ kind: 'all' })} disabled={!anyActive || readOnly}>
              Thu hồi tất cả
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card variant="sunken">
        <CardHeader>
          <CardTitle className="text-xl">Thông tin cá nhân được che như thế nào</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-base">
          <p>
            Trước khi dữ liệu vào hệ thống phân tích, tên doanh nghiệp, mã số thuế, số tài khoản và số điện thoại được thay bằng một mã. Hồ sơ này hiển thị là{' '}
            <code className="rounded-sm bg-surface-raised px-1.5 py-0.5 font-mono text-sm">{profile.token}</code>.
          </p>
          <p className="text-fg-muted">Nhật ký hệ thống cũng chỉ ghi mã này, không ghi tên thật.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <History className="size-5 text-secondary" aria-hidden="true" />
            Lịch sử phiên bản đồng ý
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <EmptyState
              title="Chưa có lịch sử đồng ý"
              description="Khi bạn cấp hoặc thu hồi đồng ý, từng thay đổi sẽ được ghi lại tại đây."
              actionLabel={readOnly ? undefined : 'Cho phép cả 3 phạm vi'}
              onAction={readOnly ? undefined : grantAll}
            />
          ) : (
            <ol className="space-y-3">
              {history.map((e) => (
                <li key={e.seq} className="flex flex-col gap-1 rounded-lg border border-border-subtle p-3 text-base sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="font-semibold">{e.action === 'CONSENT_GRANTED' ? 'Cấp đồng ý' : 'Thu hồi đồng ý'}</p>
                    <p className="text-sm text-fg-muted">{e.detail}</p>
                  </div>
                  <div className="shrink-0 text-sm text-fg-muted sm:text-right">
                    <p className="tabular-nums">{formatIctTimestamp(e.ts)}</p>
                    {e.consentVersion ? <p className="font-mono">{e.consentVersion}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <AdvisoryNotice compact />

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{target?.kind === 'all' ? 'Thu hồi cả 3 phạm vi?' : target?.kind === 'scope' ? `Thu hồi “${SCOPE_LABELS[target.scope]}”?` : 'Thu hồi đồng ý?'}</DialogTitle>
            <DialogDescription className="text-base">
              Hệ thống sẽ dừng đọc dữ liệu ngay lập tức. Bản nháp gợi ý chưa gửi cho bạn sẽ bị vô hiệu. Bạn có thể cấp lại đồng ý sau.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" size="lg">
                Giữ đồng ý
              </Button>
            </DialogClose>
            <Button variant="danger" size="lg" onClick={confirmRevoke}>
              Thu hồi ngay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
