import { ROLE_CONFIG, type RoleConfig, type RolePermissions } from '../data/roles'
import { useAuthStore } from '../store/authStore'

const NO_PERMISSIONS: RolePermissions = {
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

/** Permissions and config of the signed-in role (all false when signed out). */
export function usePermissions(): { permissions: RolePermissions; config: RoleConfig | null } {
  const role = useAuthStore((s) => s.role)
  return role ? { permissions: ROLE_CONFIG[role].permissions, config: ROLE_CONFIG[role] } : { permissions: NO_PERMISSIONS, config: null }
}
