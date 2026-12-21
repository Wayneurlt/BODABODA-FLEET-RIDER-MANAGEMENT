/**
 * The permission matrix (USER_ROLES_AND_PERMISSIONS.md). The API enforces it;
 * front-ends only use it to hide controls.
 */

export const ORG_PERMISSIONS = [
  'org.read',
  'org.update',
  'members.manage',
  'riders.read',
  'riders.write',
  'riders.credentials',
  'riders.sensitive', // unmasked national ID
  'motorbikes.read',
  'motorbikes.write',
  'assignments.manage',
  'remittance.read',
  'remittance.manage',
  'payments.read',
  'payments.approve',
  'payments.record',
  'payments.reverse',
  'payments.adjust',
  'attendance.read',
  'attendance.write',
  'leave.read',
  'leave.decide',
  'medical.read',
  'fleetops.read',
  'fleetops.write',
  'expenses.void',
  'reports.read',
  'reports.export',
  'tracking.read', // live map, trip history
  'announcements.write',
  'audit.read',
  'files.upload',
] as const;

export const SELF_PERMISSIONS = [
  'self.read',
  'self.payments.declare',
  'self.leave.apply',
  'self.sickoff.report',
  'self.profile.update',
] as const;

export const PLATFORM_PERMISSIONS = [
  'platform.dashboard',
  'platform.orgs.read',
  'platform.orgs.write',
  'platform.users.read',
  'platform.users.write',
  'platform.plans.write',
  'platform.subscriptions.write',
  'platform.settings.write',
  'platform.audit.read',
] as const;

export type OrgPermission = (typeof ORG_PERMISSIONS)[number];
export type SelfPermission = (typeof SELF_PERMISSIONS)[number];
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];
export type Permission = OrgPermission | SelfPermission | PlatformPermission;

export type OrgRoleName = 'OWNER' | 'MANAGER';
export type PlatformRoleName = 'SUPER_ADMIN' | 'SUPPORT';

const MANAGER_DENIED: ReadonlySet<OrgPermission> = new Set<OrgPermission>([
  'org.update',
  'members.manage',
  'riders.sensitive',
  'remittance.manage',
  'payments.reverse',
  'payments.adjust',
  'medical.read',
  'expenses.void',
  'audit.read',
]);

const SUPPORT_ALLOWED: ReadonlySet<PlatformPermission> = new Set<PlatformPermission>([
  'platform.dashboard',
  'platform.orgs.read',
  'platform.users.read',
  'platform.audit.read',
]);

export const ROLE_PERMISSIONS: Readonly<Record<OrgRoleName | PlatformRoleName | 'RIDER', readonly Permission[]>> = {
  OWNER: [...ORG_PERMISSIONS],
  MANAGER: ORG_PERMISSIONS.filter((p) => !MANAGER_DENIED.has(p)),
  RIDER: [...SELF_PERMISSIONS],
  SUPER_ADMIN: [...PLATFORM_PERMISSIONS],
  SUPPORT: PLATFORM_PERMISSIONS.filter((p) => SUPPORT_ALLOWED.has(p)),
};

export function hasPermission(role: keyof typeof ROLE_PERMISSIONS | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Rider statuses that may still read history but not act (USER_ROLES §3). */
export const RIDER_READ_ONLY_STATUSES = ['TERMINATED'] as const;
