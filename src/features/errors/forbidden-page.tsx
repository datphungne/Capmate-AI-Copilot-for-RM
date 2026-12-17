import { ShieldOff } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui'
import { ROLE_CONFIG } from '@/data/roles'
import { usePermissions } from '@/hooks/usePermissions'
import { usePrefsStore } from '@/store/prefsStore'
import { ErrorLayout } from './error-layout'

export function ForbiddenPage() {
  const { config } = usePermissions()
  const landingOverride = usePrefsStore((s) => s.landingRoute)
  const landing = landingOverride ?? config?.landingRoute ?? '/app'
  return (
    <ErrorLayout
      embedded
      icon={ShieldOff}
      code="403"
      title="Vai trò này chưa được mở trang này"
      description={
        config
          ? `Vai trò ${ROLE_CONFIG[config.role].label} không có quyền xem màn hình vừa chọn. Bạn có thể quay về trang làm việc của vai trò, hoặc đổi vai trò demo ở menu tài khoản.`
          : 'Bạn cần đăng nhập để xem màn hình này.'
      }
      actions={
        <>
          <Button asChild variant="accent">
            <Link to={landing}>Về trang làm việc</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/app/settings?tab=security">Xem quyền của vai trò</Link>
          </Button>
        </>
      }
    />
  )
}
