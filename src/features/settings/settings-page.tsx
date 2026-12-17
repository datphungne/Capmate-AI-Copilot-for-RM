import { useSearchParams } from 'react-router'
import { PageHeader } from '@/components/shared'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { AppearanceTab } from './appearance-tab'
import { ProfileTab } from './profile-tab'
import { SecurityTab } from './security-tab'
import { WorkspaceTab } from './workspace-tab'

const TABS = [
  { id: 'profile', label: 'Hồ sơ' },
  { id: 'workspace', label: 'Không gian làm việc' },
  { id: 'appearance', label: 'Giao diện' },
  { id: 'security', label: 'Bảo mật & quyền' },
] as const

type TabId = (typeof TABS)[number]['id']

function isTab(v: string | null): v is TabId {
  return TABS.some((t) => t.id === v)
}

export function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabId = isTab(raw) ? raw : 'profile'
  return (
    <div className="space-y-2">
      <PageHeader title="Cài đặt" description="Thông tin cá nhân, cách làm việc, giao diện và quyền truy cập." className="pb-2" />
      <Tabs
        value={tab}
        onValueChange={(v) =>
          setParams(
            (p) => {
              const next = new URLSearchParams(p)
              next.set('tab', v)
              return next
            },
            { replace: true },
          )
        }
      >
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList aria-label="Nhóm cài đặt">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="profile">
          <ProfileTab />
        </TabsContent>
        <TabsContent value="workspace">
          <WorkspaceTab />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceTab />
        </TabsContent>
        <TabsContent value="security">
          <SecurityTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
