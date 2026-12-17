import type { ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui'

/**
 * Wraps a control that may be disabled for a permission reason. When `reason` is set the child is
 * still rendered (disabled by the caller) and hovering or focusing the wrapper explains why.
 */
export function WhyDisabled({ reason, children }: { reason: string | null; children: ReactNode }) {
  if (!reason) return <>{children}</>
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex rounded-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={reason}>
            {children}
          </span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
