import { useNavigate } from 'react-router'
import { EmptyState } from '@/components/ui'

export function NotFound() {
  const navigate = useNavigate()
  return (
    <EmptyState
      title="Không tìm thấy trang"
      description="Đường dẫn này không tồn tại trong RM Workspace."
      actionLabel="Về hàng đợi 06:00"
      onAction={() => navigate('/')}
    />
  )
}
