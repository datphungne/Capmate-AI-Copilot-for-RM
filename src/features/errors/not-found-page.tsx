import { Compass } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Button } from '@/components/ui'
import { ErrorLayout } from './error-layout'

export function NotFoundPage({ embedded = false }: { embedded?: boolean }) {
  const { pathname } = useLocation()
  return (
    <ErrorLayout
      embedded={embedded}
      icon={Compass}
      code="404"
      title="Không tìm thấy trang"
      description={
        <>
          Đường dẫn <span className="break-all font-mono text-sm text-fg">{pathname}</span> không có trong CapMate. Có thể trang đã được đổi chỗ hoặc liên kết bị gõ sai.
        </>
      }
      actions={
        <>
          <Button asChild variant="accent">
            <Link to="/app">Về tổng quan</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/">Trang chủ</Link>
          </Button>
        </>
      }
    />
  )
}
