import { Check, Pencil, SearchX, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ConfirmDialog } from '@/components/shared'
import {
  Button,
  EmptyState,
  Input,
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from '@/components/ui'
import { isInternalRole, NAV_LABELS, NAV_ROUTES, ROLE_CONFIG } from '@/data/roles'
import { useAuthStore } from '@/store/authStore'
import {
  DENSITY_LABELS,
  LANGUAGE_LABELS,
  usePrefsStore,
  type Density,
  type Language,
  type NotificationPrefs,
  type QueuePreset,
} from '@/store/prefsStore'
import { SettingRow, SettingsSection } from './settings-ui'

const NOTIFICATION_ROWS: readonly { key: keyof NotificationPrefs; title: string; description: string }[] = [
  { key: 'dueSoon', title: 'Hồ sơ sắp đến hạn', description: 'Báo khi số ngày còn lại xuống dưới 7.' },
  { key: 'draftPending', title: 'Bản nháp chờ ký duyệt', description: 'Báo khi có bản nháp sang bước rà soát.' },
  { key: 'consentChange', title: 'Thay đổi đồng ý dữ liệu', description: 'Báo khi khách cấp hoặc khách ngừng chia sẻ.' },
  { key: 'documentUploaded', title: 'Chứng từ mới từ khách', description: 'Báo khi khách tải lên hoặc xác nhận chứng từ.' },
  { key: 'emailDigest', title: 'Tóm tắt qua email mỗi sáng', description: 'Gửi một email sau lần quét 06:00.' },
]

const DEFAULT_LANDING = '__default'

function presetSummary(p: QueuePreset): string {
  const active = Object.values(p.filters).filter((v) => v !== null && v !== false && v !== '' && v !== 'all' && !(Array.isArray(v) && v.length === 0)).length
  const parts = [p.query ? `Tìm “${p.query}”` : null, active ? `${active} bộ lọc` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'Không có bộ lọc'
}

function PresetRow({ preset, onDelete }: { preset: QueuePreset; onDelete: () => void }) {
  const update = usePrefsStore((s) => s.updatePreset)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(preset.name)
  const commit = () => {
    if (name.trim().length === 0) return
    update(preset.id, { name })
    setEditing(false)
    toast.success('Đã đổi tên bộ lọc')
  }
  return (
    <li className="flex flex-wrap items-center gap-2 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-48">
        {editing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              commit()
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Tên bộ lọc" className="h-9" autoFocus />
            <Button type="submit" size="icon-sm" variant="accent" aria-label="Lưu tên" disabled={name.trim().length === 0}>
              <Check aria-hidden />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Huỷ đổi tên"
              onClick={() => {
                setName(preset.name)
                setEditing(false)
              }}
            >
              <X aria-hidden />
            </Button>
          </form>
        ) : (
          <>
            <p className="truncate text-sm font-medium text-fg">{preset.name}</p>
            <p className="truncate text-xs text-fg-muted">{presetSummary(preset)}</p>
          </>
        )}
      </div>
      {editing ? null : (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Đổi tên ${preset.name}`} onClick={() => setEditing(true)}>
            <Pencil aria-hidden />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Xoá ${preset.name}`} onClick={onDelete}>
            <Trash2 aria-hidden />
          </Button>
        </div>
      )}
    </li>
  )
}

export function WorkspaceTab() {
  const navigate = useNavigate()
  const role = useAuthStore((s) => s.role)
  const prefs = usePrefsStore()
  const [toDelete, setToDelete] = useState<QueuePreset | null>(null)
  if (!role) return null
  const cfg = ROLE_CONFIG[role]
  const landingOptions = cfg.nav.filter((k) => k !== 'settings')
  const defaultKey = cfg.nav.find((k) => k !== 'settings' && (NAV_ROUTES[k] === cfg.landingRoute || cfg.landingRoute.startsWith(`${NAV_ROUTES[k]}/`) && k !== 'dashboard'))
  const defaultLabel = NAV_LABELS[defaultKey ?? 'dashboard']
  const currentLanding = prefs.landingRoute && landingOptions.some((k) => NAV_ROUTES[k] === prefs.landingRoute) ? prefs.landingRoute : DEFAULT_LANDING

  return (
    <div className="space-y-5">
      <SettingsSection title="Không gian làm việc" description="Chọn nơi bắt đầu và cách hiển thị. Mọi thay đổi được lưu ngay.">
        <div className="divide-y divide-border-subtle">
          <SettingRow title="Trang mở đầu" description={`Mặc định của vai trò: ${defaultLabel}.`}>
            <Select
              value={currentLanding}
              onValueChange={(v) => {
                prefs.setLandingRoute(v === DEFAULT_LANDING ? null : v)
                toast.success('Đã lưu trang mở đầu')
              }}
            >
              <SelectTrigger className="w-56" aria-label="Trang mở đầu">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT_LANDING}>Theo vai trò</SelectItem>
                {landingOptions.map((k) => (
                  <SelectItem key={k} value={NAV_ROUTES[k]}>
                    {NAV_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow title="Mật độ hiển thị" description="Gọn giúp bảng và danh sách chứa nhiều dòng hơn.">
            <RadioGroup value={prefs.density} onValueChange={(v) => prefs.setDensity(v as Density)} className="grid-flow-col gap-4" aria-label="Mật độ hiển thị">
              {(Object.keys(DENSITY_LABELS) as Density[]).map((d) => (
                <label key={d} className="flex cursor-pointer items-center gap-2 text-sm">
                  <RadioGroupItem value={d} id={`density-${d}`} />
                  {DENSITY_LABELS[d]}
                </label>
              ))}
            </RadioGroup>
          </SettingRow>
          <SettingRow title="Ngôn ngữ" description="Mã kỹ thuật như fact_id vẫn giữ nguyên bằng tiếng Anh.">
            <Select value={prefs.language} onValueChange={(v) => prefs.setLanguage(v as Language)}>
              <SelectTrigger className="w-56" aria-label="Ngôn ngữ">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(LANGUAGE_LABELS) as Language[]).map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANGUAGE_LABELS[l]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
        </div>
      </SettingsSection>

      <SettingsSection title="Thông báo" description="Chỉ những loại đang bật mới hiện trong chuông thông báo.">
        <div className="divide-y divide-border-subtle">
          {NOTIFICATION_ROWS.map((r) => (
            <SettingRow key={r.key} title={r.title} description={r.description}>
              <Switch checked={prefs.notifications[r.key]} onCheckedChange={(v) => prefs.setNotificationPref(r.key, v)} aria-label={r.title} />
            </SettingRow>
          ))}
        </div>
      </SettingsSection>

      {isInternalRole(role) ? (
        <SettingsSection title="Bộ lọc danh sách ưu tiên đã lưu" description="Tạo bộ lọc mới từ màn hình Danh sách ưu tiên, rồi đổi tên hoặc xoá tại đây.">
          {prefs.queuePresets.length === 0 ? (
            <EmptyState icon={SearchX} title="Chưa có bộ lọc đã lưu" description="Lọc danh sách ưu tiên theo ưu tiên hoặc tín hiệu rồi chọn lưu bộ lọc." actionLabel="Mở danh sách ưu tiên" onAction={() => navigate('/app/queue')} className="py-8" />
          ) : (
            <ul className="divide-y divide-border-subtle">
              {prefs.queuePresets.map((p) => (
                <PresetRow key={p.id} preset={p} onDelete={() => setToDelete(p)} />
              ))}
            </ul>
          )}
        </SettingsSection>
      ) : null}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => {
          if (!o) setToDelete(null)
        }}
        title="Xoá bộ lọc đã lưu?"
        description={toDelete ? `Bộ lọc “${toDelete.name}” sẽ bị xoá khỏi trình duyệt này.` : undefined}
        confirmLabel="Xoá"
        destructive
        onConfirm={() => {
          if (toDelete) prefs.removePreset(toDelete.id)
          setToDelete(null)
          toast.success('Đã xoá bộ lọc')
        }}
      />
    </div>
  )
}
