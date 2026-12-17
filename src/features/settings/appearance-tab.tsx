import { Check } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui'
import { getStoredTheme, setTheme, subscribeTheme, type ThemePreference } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { DENSITY_LABELS, usePrefsStore, type Density } from '@/store/prefsStore'
import { SettingsSection } from './settings-ui'
import './settings.css'

const THEMES: readonly { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'light', label: 'Sáng', hint: 'Nền kem, chữ đậm. Hợp văn phòng nhiều ánh sáng.' },
  { value: 'dark', label: 'Tối', hint: 'Nền xanh đen, giảm chói khi làm việc muộn.' },
  { value: 'system', label: 'Theo hệ thống', hint: 'Tự đổi theo cài đặt của thiết bị.' },
]

/** Miniature of the app (sidebar, card, button) drawn with the tokens of the scope it sits in. */
function MiniApp() {
  return (
    <div className="flex h-24 overflow-hidden rounded-input border border-border-subtle bg-canvas text-fg">
      <div className="w-9 shrink-0 space-y-1.5 border-r border-border-subtle bg-panel p-1.5">
        <div className="h-2 rounded-xs bg-accent" />
        <div className="h-1.5 rounded-xs bg-sunken" />
        <div className="h-1.5 rounded-xs bg-sunken" />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5 p-2">
        <div className="h-2 w-1/2 rounded-xs bg-fg" />
        <div className="space-y-1 rounded-sm border border-border-subtle bg-elevated p-1.5">
          <div className="h-1.5 w-3/4 rounded-xs bg-fg-muted" />
          <div className="h-1.5 w-1/2 rounded-xs bg-fg-subtle" />
        </div>
        <div className="h-3 w-10 rounded-xs bg-accent" />
      </div>
    </div>
  )
}

function ThemePreview({ value }: { value: ThemePreference }) {
  if (value === 'system')
    return (
      <div className="grid grid-cols-2 gap-1">
        <div className="preview-light"><MiniApp /></div>
        <div className="dark"><MiniApp /></div>
      </div>
    )
  return <div className={value === 'dark' ? 'dark' : 'preview-light'}><MiniApp /></div>
}

function DensityPreview({ density }: { density: Density }) {
  const rows = density === 'compact' ? 5 : 4
  return (
    <div className="rounded-input border border-border-subtle bg-canvas p-2">
      <div className="overflow-hidden rounded-sm border border-border-subtle bg-elevated">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className={cn('flex items-center gap-2 border-b border-border-subtle px-2 last:border-b-0', density === 'compact' ? 'h-4' : 'h-6')}>
            <div className="h-1.5 w-10 rounded-xs bg-fg-muted" />
            <div className="h-1.5 flex-1 rounded-xs bg-sunken" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function AppearanceTab() {
  const theme = useSyncExternalStore(subscribeTheme, getStoredTheme, () => 'system' as ThemePreference)
  const density = usePrefsStore((s) => s.density)
  const setDensity = usePrefsStore((s) => s.setDensity)
  return (
    <div className="space-y-5">
      <SettingsSection title="Giao diện" description="Đổi có hiệu lực ngay trên toàn ứng dụng.">
        <RadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemePreference)} aria-label="Chế độ giao diện" className="grid gap-3 sm:grid-cols-3">
          {THEMES.map((t) => (
            <label
              key={t.value}
              htmlFor={`theme-${t.value}`}
              className={cn(
                'flex cursor-pointer flex-col gap-3 rounded-card border bg-panel p-3 transition-colors duration-150 hover:border-border-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
                theme === t.value ? 'border-accent ring-1 ring-accent' : 'border-border-subtle',
              )}
            >
              <ThemePreview value={t.value} />
              <span className="flex items-start gap-2">
                <RadioGroupItem value={t.value} id={`theme-${t.value}`} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-sm font-semibold text-fg">
                    {t.label}
                    {theme === t.value ? <Check aria-hidden className="size-3.5 text-accent" /> : null}
                  </span>
                  <span className="block text-xs text-fg-muted">{t.hint}</span>
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </SettingsSection>

      <SettingsSection title="Mật độ" description="Áp dụng cho khu vực nội dung, không đổi cỡ chữ.">
        <RadioGroup value={density} onValueChange={(v) => setDensity(v as Density)} aria-label="Mật độ hiển thị" className="grid gap-3 sm:grid-cols-2">
          {(Object.keys(DENSITY_LABELS) as Density[]).map((d) => (
            <label
              key={d}
              htmlFor={`dens-${d}`}
              className={cn(
                'flex cursor-pointer flex-col gap-3 rounded-card border bg-panel p-3 transition-colors duration-150 hover:border-border-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
                density === d ? 'border-accent ring-1 ring-accent' : 'border-border-subtle',
              )}
            >
              <DensityPreview density={d} />
              <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                <RadioGroupItem value={d} id={`dens-${d}`} />
                {DENSITY_LABELS[d]}
              </span>
            </label>
          ))}
        </RadioGroup>
      </SettingsSection>
    </div>
  )
}
