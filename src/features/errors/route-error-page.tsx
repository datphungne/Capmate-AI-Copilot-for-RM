import { RotateCcw, TriangleAlert } from 'lucide-react'
import { Link, useRouteError } from 'react-router'
import { Button } from '@/components/ui'
import { ErrorLayout } from './error-layout'

/** Router errorElement: shows a short message with a retry that reloads the route. */
export function RouteErrorPage() {
  const error = useRouteError()
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : null
  return (
    <ErrorLayout
      icon={TriangleAlert}
      code="Lỗi hiển thị"
      title="Màn hình này gặp lỗi"
      description={
        <>
          Dữ liệu của bạn vẫn được lưu trên trình duyệt. Hãy thử tải lại màn hình.
          {detail ? <span className="mt-2 block break-words font-mono text-xs text-fg-subtle">{detail}</span> : null}
        </>
      }
      actions={
        <>
          <Button variant="accent" onClick={() => window.location.reload()}>
            <RotateCcw aria-hidden />
            Thử lại
          </Button>
          <Button asChild variant="outline">
            <Link to="/app">Về tổng quan</Link>
          </Button>
        </>
      }
    />
  )
}
