import { Save, Undo2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Avatar, AvatarFallback, Button, Input, initialsOf, toast } from '@/components/ui'
import { ROLE_CONFIG } from '@/data/roles'
import { Field, SettingsSection } from './settings-ui'
import { useProfile, useProfileStore } from './profile-store'

const PHONE_RE = /^(\+84|0)\d{9}$/

export function validatePhone(raw: string): string | null {
  const v = raw.replace(/[\s.-]/g, '')
  if (v === '') return null
  return PHONE_RE.test(v) ? null : 'Số điện thoại cần dạng 09xx xxx xxx hoặc +84 9xx xxx xxx'
}

function maskPhone(raw: string): string {
  const v = raw.replace(/[\s.-]/g, '')
  return v.length < 6 ? '' : `${v.slice(0, 2)}${'•'.repeat(v.length - 5)}${v.slice(-3)}`
}

export function ProfileTab() {
  const profile = useProfile()
  const save = useProfileStore((s) => s.saveProfile)
  const [name, setName] = useState(profile?.name ?? '')
  const [branch, setBranch] = useState(profile?.branch ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [touched, setTouched] = useState(false)
  if (!profile) return null

  const nameError = name.trim().length < 2 ? 'Họ tên cần ít nhất 2 ký tự' : null
  const phoneError = validatePhone(phone)
  const dirty = name !== profile.name || branch !== profile.branch || phone !== profile.phone

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (nameError || phoneError) return
    save(profile.id, { name: name.trim(), branch: branch.trim(), phone: phone.trim() })
    toast.success('Đã lưu hồ sơ')
  }

  const revert = () => {
    setName(profile.name)
    setBranch(profile.branch)
    setPhone(profile.phone)
    setTouched(false)
  }

  return (
    <SettingsSection title="Hồ sơ" description="Thông tin hiển thị trên bản nháp, nhật ký và thông báo của bạn.">
      <div className="mb-5 flex items-center gap-3">
        <Avatar size="lg">
          <AvatarFallback>{initialsOf(profile.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate font-semibold text-fg">{profile.name}</p>
          <p className="truncate text-sm text-fg-muted">
            {ROLE_CONFIG[profile.role].label} · <span className="font-mono">{profile.id}</span>
          </p>
        </div>
      </div>
      <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field id="pf-name" label="Họ tên" error={touched ? nameError : null}>
          <Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !!nameError} aria-describedby={touched && nameError ? 'pf-name-error' : undefined} autoComplete="name" />
        </Field>
        <Field id="pf-email" label="Email công việc" hint="Email dùng để đăng nhập nên không sửa tại đây.">
          <Input id="pf-email" value={profile.email} readOnly aria-describedby="pf-email-hint" className="bg-surface-sunken text-fg-muted" />
        </Field>
        <Field id="pf-branch" label="Đơn vị">
          <Input id="pf-branch" value={branch} onChange={(e) => setBranch(e.target.value)} autoComplete="organization" />
        </Field>
        <Field
          id="pf-phone"
          label="Số điện thoại"
          error={phoneError ?? undefined}
          hint={phone && !phoneError ? `Hiển thị ở nơi khác: ${maskPhone(phone) || 'chưa đủ số'}` : 'Không bắt buộc. Chỉ lưu trên trình duyệt này.'}
        >
          <Input id="pf-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!phoneError} aria-describedby={phoneError ? 'pf-phone-error' : 'pf-phone-hint'} autoComplete="tel" placeholder="09xx xxx xxx" />
        </Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" variant="accent" disabled={!dirty}>
            <Save aria-hidden />
            Lưu thay đổi
          </Button>
          <Button type="button" variant="ghost" disabled={!dirty} onClick={revert}>
            <Undo2 aria-hidden />
            Hoàn tác
          </Button>
        </div>
      </form>
    </SettingsSection>
  )
}
