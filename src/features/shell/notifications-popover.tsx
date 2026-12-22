import { withBusinessName } from '@/data/business-names'
import { Bell, BellOff, CheckCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Popover, PopoverContent, PopoverTrigger, Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui'
import { cn } from '@/lib/utils'
import { NOTIFICATION_KIND_LABELS, useNotificationStore, type AppNotification } from '@/store/notificationStore'
import { useVisibleNotifications } from './use-visible-notifications'

/** "03/12 09:10" from an ISO timestamp with offset. */
function stamp(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`
}

export function NotificationsPopover() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { items, unread } = useVisibleNotifications()
  const markRead = useNotificationStore((s) => s.markRead)
  const markAllRead = useNotificationStore((s) => s.markAllRead)

  const openItem = (n: AppNotification) => {
    markRead(n.id)
    setOpen(false)
    if (n.href) navigate(n.href)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'} className="relative">
              <Bell aria-hidden />
              {unread ? <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent ring-2 ring-surface-raised" /> : null}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Thông báo</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Thông báo</h2>
            <p className="text-xs text-fg-muted tabular-nums">{unread ? `${unread} chưa đọc` : 'Đã đọc hết'}</p>
          </div>
          <Button variant="ghost" size="sm" disabled={unread === 0} onClick={() => markAllRead()}>
            <CheckCheck aria-hidden />
            Đọc tất cả
          </Button>
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-fg-muted">
            <BellOff aria-hidden className="size-6" />
            Chưa có thông báo. Bật loại thông báo trong Cài đặt nếu bạn cần.
          </div>
        ) : (
          <ul className="max-h-[min(24rem,60dvh)] overflow-y-auto py-1">
            {items.slice(0, 12).map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => openItem(n)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-sunken"
                >
                  <span
                    aria-hidden
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent ring-1 ring-border-strong' : 'bg-accent')}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 text-2xs text-fg-subtle">
                      <span>{NOTIFICATION_KIND_LABELS[n.kind]}</span>
                      <span className="font-figure tabular-nums">{stamp(n.at)}</span>
                    </span>
                    <span className={cn('mt-0.5 block text-sm', n.read ? 'text-fg-muted' : 'font-semibold text-fg')}>{withBusinessName(n.title, n.caseId)}</span>
                    <span className="mt-0.5 line-clamp-2 block text-xs text-fg-muted">{n.body}</span>
                    {n.read ? null : <span className="sr-only">Chưa đọc</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
