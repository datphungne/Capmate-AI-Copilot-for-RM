/**
 * Roles, navigation access and permissions of the five demo personas.
 * Customers are always shown by business token (BIZ_xxxx), never by name.
 */

export type Role = 'rm' | 'credit' | 'risk' | 'sme_owner' | 'hkd_owner'

export const ROLES: readonly Role[] = ['rm', 'credit', 'risk', 'sme_owner', 'hkd_owner']

export type NavKey = 'dashboard' | 'queue' | 'pipeline' | 'products' | 'audit' | 'portal' | 'settings'

export const NAV_KEYS: readonly NavKey[] = ['dashboard', 'queue', 'pipeline', 'products', 'audit', 'portal', 'settings']

export const NAV_LABELS: Readonly<Record<NavKey, string>> = {
  dashboard: 'Tổng quan',
  queue: 'Danh sách ưu tiên',
  pipeline: 'Tiến độ hồ sơ',
  products: 'Sản phẩm',
  audit: 'Nhật ký',
  portal: 'Cổng khách hàng',
  settings: 'Cài đặt',
}

export const NAV_ROUTES: Readonly<Record<NavKey, string>> = {
  dashboard: '/app',
  queue: '/app/queue',
  pipeline: '/app/pipeline',
  products: '/app/products',
  audit: '/app/audit',
  portal: '/app/portal',
  settings: '/app/settings',
}

export interface RolePermissions {
  /** run the daily triage queue and add profiles to the pipeline */
  canTriage: boolean
  /** create manual intake cases, move cases between states, assign, add notes */
  canManageCases: boolean
  canEditDraft: boolean
  /** RM sign-off that sends advice to the customer portal */
  canRelease: boolean
  canReturnCase: boolean
  canExportPack: boolean
  canSeeAudit: boolean
  canEditRules: boolean
  /** change consent for the business the user owns */
  canManageConsent: boolean
  canUploadDocuments: boolean
  /** use the What-If simulator */
  canRunWhatIf: boolean
  /** user only sees their own business */
  ownBusinessOnly: boolean
}

export interface RoleConfig {
  role: Role
  label: string
  shortLabel: string
  description: string
  landingRoute: string
  nav: readonly NavKey[]
  permissions: RolePermissions
}

const NONE: RolePermissions = {
  canTriage: false,
  canManageCases: false,
  canEditDraft: false,
  canRelease: false,
  canReturnCase: false,
  canExportPack: false,
  canSeeAudit: false,
  canEditRules: false,
  canManageConsent: false,
  canUploadDocuments: false,
  canRunWhatIf: false,
  ownBusinessOnly: false,
}

export const ROLE_CONFIG: Readonly<Record<Role, RoleConfig>> = {
  rm: {
    role: 'rm',
    label: 'Chuyên viên QHKH (RM)',
    shortLabel: 'RM',
    description: 'Xem danh sách ưu tiên, chẩn đoán thiếu hụt tiền mặt, thử tình huống, chỉnh và ký gửi khuyến nghị cho khách.',
    landingRoute: '/app',
    nav: ['dashboard', 'queue', 'pipeline', 'products', 'audit', 'portal', 'settings'],
    permissions: {
      ...NONE,
      canTriage: true,
      canManageCases: true,
      canEditDraft: true,
      canRelease: true,
      canReturnCase: true,
      canExportPack: true,
      canSeeAudit: true,
      canRunWhatIf: true,
    },
  },
  credit: {
    role: 'credit',
    label: 'Thẩm định tín dụng',
    shortLabel: 'Thẩm định',
    description: 'Đọc hồ sơ, xuất bộ hồ sơ vay và trả lại hồ sơ. Không được gửi khuyến nghị cho khách.',
    landingRoute: '/app/pipeline',
    nav: ['dashboard', 'pipeline', 'products', 'portal', 'settings'],
    permissions: { ...NONE, canReturnCase: true, canExportPack: true, canRunWhatIf: true },
  },
  risk: {
    role: 'risk',
    label: 'Quản trị rủi ro',
    shortLabel: 'Rủi ro',
    description: 'Xem toàn bộ hồ sơ, nhật ký kiểm toán, tỷ lệ RM chỉnh sửa và cấu hình quy tắc. Không chỉnh nội dung tư vấn.',
    landingRoute: '/app/audit',
    nav: ['dashboard', 'queue', 'pipeline', 'products', 'audit', 'portal', 'settings'],
    permissions: { ...NONE, canTriage: true, canSeeAudit: true, canEditRules: true, canRunWhatIf: true },
  },
  sme_owner: {
    role: 'sme_owner',
    label: 'Chủ doanh nghiệp',
    shortLabel: 'Doanh nghiệp',
    description: 'Chỉ thấy doanh nghiệp của mình: đồng ý chia sẻ dữ liệu, tải chứng từ, đọc khuyến nghị đã gửi, thử tình huống đơn giản.',
    landingRoute: '/app/portal',
    nav: ['portal', 'settings'],
    permissions: { ...NONE, canManageConsent: true, canUploadDocuments: true, canRunWhatIf: true, ownBusinessOnly: true },
  },
  hkd_owner: {
    role: 'hkd_owner',
    label: 'Chủ hộ kinh doanh',
    shortLabel: 'Hộ kinh doanh',
    description: 'Giao diện đơn giản: đồng ý chia sẻ dữ liệu, lộ trình bằng ngôn ngữ dễ hiểu, tối đa 3 câu hỏi.',
    landingRoute: '/app/portal/hkd',
    nav: ['portal', 'settings'],
    permissions: { ...NONE, canManageConsent: true, canUploadDocuments: true, ownBusinessOnly: true },
  },
}

export function canAccessNav(role: Role | null, key: NavKey): boolean {
  return role !== null && ROLE_CONFIG[role].nav.includes(key)
}

export function isInternalRole(role: Role | null): boolean {
  return role === 'rm' || role === 'credit' || role === 'risk'
}

export interface DemoAccount {
  id: string
  role: Role
  name: string
  email: string
  /** job title or business description shown under the name */
  title: string
  branch: string
  /** for owner roles: the case id of their business */
  businessCaseId: string | null
  /** for owner roles: masked token shown instead of a name */
  businessToken: string | null
}

/** Demo password shown on the login screen. Local mock only. */

/** Seeded accounts are loaded from /api/demo-accounts before the UI renders. */
export const DEMO_ACCOUNTS = {} as Record<Role, DemoAccount>

export function hydrateDemoAccounts(accounts: readonly DemoAccount[]): void {
  for (const role of ROLES) delete DEMO_ACCOUNTS[role]
  for (const account of accounts) DEMO_ACCOUNTS[account.role] = account
  for (const role of ROLES) if (!DEMO_ACCOUNTS[role]) throw new Error(`Missing demo account: ${role}`)
}
