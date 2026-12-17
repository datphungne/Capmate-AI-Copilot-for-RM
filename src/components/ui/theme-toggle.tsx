import { useSyncExternalStore } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { getStoredTheme, setTheme, subscribeTheme, type ThemePreference } from '@/lib/theme'
import { cn } from '@/lib/utils'

const options: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Giao diện sáng', Icon: Sun },
  { value: 'system', label: 'Theo hệ thống', Icon: Monitor },
  { value: 'dark', label: 'Giao diện tối', Icon: Moon },
]

export function ThemeToggle({ className }: { className?: string }) {
  const pref = useSyncExternalStore(subscribeTheme, getStoredTheme, () => 'system' as ThemePreference)
  return (
    <div role="radiogroup" aria-label="Chế độ giao diện" className={cn('inline-flex rounded-input bg-surface-sunken p-1', className)}>
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={pref === value}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            'inline-flex size-8 items-center justify-center rounded-badge text-fg-muted transition-colors duration-150 hover:text-fg',
            pref === value && 'bg-surface-raised text-fg shadow-sm',
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
