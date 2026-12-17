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
  queue: 'Hàng đợi',
  pipeline: 'Pipeline',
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
    description: 'Phân loại hàng đợi, chẩn đoán thiếu hụt tiền mặt, chạy What-If, chỉnh và ký gửi khuyến nghị cho khách.',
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
    description: 'Đọc hồ sơ, xuất bộ hồ sơ sơ bộ và trả lại hồ sơ. Không được gửi khuyến nghị cho khách.',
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
    description: 'Chỉ thấy doanh nghiệp của mình: đồng ý chia sẻ dữ liệu, tải chứng từ, đọc khuyến nghị đã gửi, What-If đơn giản.',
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
export const DEMO_PASSWORD = 'Demo@2026'

export const DEMO_ACCOUNTS: Readonly<Record<Role, DemoAccount>> = {
  rm: {
    id: 'RM_0412',
    role: 'rm',
    name: 'Trần Minh Khoa',
    email: 'khoa.tran@capmate.vn',
    title: 'Chuyên viên QHKH doanh nghiệp SME',
    branch: 'Trung tâm SME Hà Nội',
    businessCaseId: null,
    businessToken: null,
  },
  credit: {
    id: 'CA_0127',
    role: 'credit',
    name: 'Lê Thu Hà',
    email: 'ha.le@capmate.vn',
    title: 'Chuyên viên thẩm định tín dụng',
    branch: 'Khối Thẩm định miền Bắc',
    businessCaseId: null,
    businessToken: null,
  },
  risk: {
    id: 'RK_0066',
    role: 'risk',
    name: 'Phạm Quốc Bảo',
    email: 'bao.pham@capmate.vn',
    title: 'Chuyên viên quản trị rủi ro mô hình',
    branch: 'Khối Quản trị rủi ro',
    businessCaseId: null,
    businessToken: null,
  },
  sme_owner: {
    id: 'OW_7F3A',
    role: 'sme_owner',
    name: 'Chủ doanh nghiệp BIZ_7F3A',
    email: 'biz7f3a@khachhang.capmate.vn',
    title: 'Doanh nghiệp chế biến thực phẩm',
    branch: 'Cổng khách hàng',
    businessCaseId: 'SME0001',
    businessToken: 'BIZ_7F3A',
  },
  hkd_owner: {
    id: 'OW_HKD1',
    role: 'hkd_owner',
    name: 'Chủ hộ kinh doanh BIZ_19CB',
    email: 'biz19cb@khachhang.capmate.vn',
    title: 'Hộ kinh doanh phân phối dược phẩm',
    branch: 'Cổng khách hàng',
    businessCaseId: 'SME1301',
    businessToken: 'BIZ_19CB',
  },
}
