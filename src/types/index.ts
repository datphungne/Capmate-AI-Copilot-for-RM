/** Central re-exports of the main domain types. */
export type {
  CicGroup,
  CollateralRequirement,
  CollateralType,
  Counterparty,
  FundingSource,
  IndustryCode,
  IsoDate,
  LegalForm,
  Portfolio,
  Product,
  ProductScope,
  ScopeCode,
  Sme,
  TargetSegment,
} from '../data/types'
export type { AuditAction, AuditActorKind, AuditEntry } from '../data/audit'
export type { DemoCase, DemoCaseId } from '../data/cases'
export type { DemoAccount, NavKey, Role, RoleConfig, RolePermissions } from '../data/roles'
export type {
  Decision,
  Fact,
  FactSource,
  Forecast,
  PriorityCode,
  ProductEvaluation,
  RuleId,
  RuleState,
  Triage,
  TriggerCode,
  WhatIfDeltas,
} from '../engine/types'
export type { CaseView } from '../engine/view'
export type { AuthUser, RegisterPayload } from '../store/authStore'
export type { CaseNote, CaseRecord, CaseState, IntakeCase, IntakePayload, ReleaseCheck, RiskFlag } from '../store/caseStore'
export type { ConsentRecord, ConsentScope, ScopeStatus } from '../store/consentStore'
export type { AppNotification, NotificationKind } from '../store/notificationStore'
export type { Density, Language, QueuePreset } from '../store/prefsStore'
