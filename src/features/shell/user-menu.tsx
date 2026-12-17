import { ChevronDown, LogOut, Monitor, Moon, RotateCcw, Sun, UserCog, UserRound } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import {
  Avatar,
  AvatarFallback,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  initialsOf,
  toast,
} from '@/components/ui'
import { ROLE_CONFIG, ROLES, type Role } from '@/data/roles'
import { useProfile } from '@/features/settings/profile-store'
import { getStoredTheme, setTheme, subscribeTheme, type ThemePreference } from '@/lib/theme'
import { useAuthStore } from '@/store/authStore'
import { landingFor } from './nav-model'
import { useShellUi } from './shell-store'

export function UserMenu() {
  const navigate = useNavigate()
  const profile = useProfile()
  const loginAs = useAuthStore((s) => s.loginAs)
  const logout = useAuthStore((s) => s.logout)
  const setResetOpen = useShellUi((s) => s.setResetOpen)
  const theme = useSyncExternalStore(subscribeTheme, getStoredTheme, () => 'system' as ThemePreference)
  if (!profile) return null
  const cfg = ROLE_CONFIG[profile.role]

  const switchRole = (value: string) => {
    const role = ROLES.find((r) => r === value)
    if (!role || role === profile.role) return
    loginAs(role as Role)
    toast.success(`Đã chuyển sang vai trò ${ROLE_CONFIG[role].label}`)
    navigate(landingFor(role))
  }

  const signOut = () => {
    navigate('/login', { replace: true })
    logout()
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Tài khoản của ${profile.name}`}
        className="flex h-10 items-center gap-2 rounded-input pl-1 pr-1 transition-colors duration-150 ease-out hover:bg-surface-sunken md:pr-2"
      >
        <Avatar size="sm">
          <AvatarFallback>{initialsOf(profile.name)}</AvatarFallback>
        </Avatar>
        <span className="hidden max-w-32 truncate text-sm font-medium text-fg md:block">{profile.name}</span>
        <ChevronDown aria-hidden className="hidden size-3.5 text-fg-subtle md:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="px-2 py-2">
          <p className="truncate text-sm font-semibold text-fg">{profile.name}</p>
          <p className="truncate text-xs text-fg-muted">{profile.email}</p>
          <p className="mt-1 truncate text-xs font-medium text-accent">{cfg.label}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/app/settings?tab=profile')}>
          <UserRound aria-hidden />
          Hồ sơ
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <UserCog aria-hidden />
            Đổi vai trò demo
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-60">
            <DropdownMenuRadioGroup value={profile.role} onValueChange={switchRole}>
              {ROLES.map((r) => (
                <DropdownMenuRadioItem key={r} value={r}>
                  {ROLE_CONFIG[r].label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Sun aria-hidden />
            Giao diện
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemePreference)}>
              <DropdownMenuRadioItem value="light">
                <Sun aria-hidden /> Sáng
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">
                <Moon aria-hidden /> Tối
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">
                <Monitor aria-hidden /> Theo hệ thống
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={() => setResetOpen(true)}>
          <RotateCcw aria-hidden />
          Khôi phục dữ liệu demo
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={signOut}>
          <LogOut aria-hidden />
          Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
