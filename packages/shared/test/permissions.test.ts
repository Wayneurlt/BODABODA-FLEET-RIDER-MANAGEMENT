import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasPermission, ROLE_PERMISSIONS } from '../src/permissions';
import * as enums from '../src/enums';
import { canTransition, PAYMENT_TRANSITIONS } from '../src/state-machines';
import { normalisePhone, normaliseReference, normaliseRegistration } from '../src/normalise';

describe('permission matrix', () => {
  it('gives owners everything in the organisation', () => {
    expect(hasPermission('OWNER', 'payments.reverse')).toBe(true);
    expect(hasPermission('OWNER', 'medical.read')).toBe(true);
  });

  it('withholds owner-only powers from managers', () => {
    for (const p of ['payments.reverse', 'payments.adjust', 'remittance.manage', 'medical.read', 'audit.read', 'org.update'] as const) {
      expect(hasPermission('MANAGER', p)).toBe(false);
    }
    expect(hasPermission('MANAGER', 'payments.approve')).toBe(true);
  });

  it('keeps riders, owners and platform staff in separate worlds', () => {
    expect(hasPermission('RIDER', 'payments.approve')).toBe(false);
    expect(hasPermission('OWNER', 'platform.orgs.read')).toBe(false);
    expect(hasPermission('SUPER_ADMIN', 'payments.read')).toBe(false);
    expect(hasPermission('SUPPORT', 'platform.orgs.write')).toBe(false);
    expect(hasPermission(null, 'org.read')).toBe(false);
  });

  it('has no empty roles', () => {
    for (const perms of Object.values(ROLE_PERMISSIONS)) expect(perms.length).toBeGreaterThan(0);
  });
});

describe('payment state machine', () => {
  it('forbids double approval and approving rejected payments', () => {
    expect(canTransition(PAYMENT_TRANSITIONS, 'approve', 'PENDING')).toBe(true);
    expect(canTransition(PAYMENT_TRANSITIONS, 'approve', 'DISPUTED')).toBe(true);
    expect(canTransition(PAYMENT_TRANSITIONS, 'approve', 'APPROVED')).toBe(false);
    expect(canTransition(PAYMENT_TRANSITIONS, 'approve', 'REJECTED')).toBe(false);
    expect(canTransition(PAYMENT_TRANSITIONS, 'reverse', 'PENDING')).toBe(false);
  });
});

describe('normalisation', () => {
  it('normalises Kenyan phone numbers to E.164', () => {
    for (const v of ['0712345678', '712345678', '254712345678', '+254 712 345 678', '0712-345-678']) {
      expect(normalisePhone(v)).toBe('+254712345678');
    }
    expect(normalisePhone('0110123456')).toBe('+254110123456');
    expect(normalisePhone('12345')).toBeNull();
  });

  it('normalises registration numbers and references', () => {
    expect(normaliseRegistration('kmea123b')).toBe('KMEA 123B');
    expect(normaliseRegistration('KMEA-123B')).toBe('KMEA 123B');
    expect(normaliseReference('  sgk 12ab3 ')).toBe('SGK12AB3');
    expect(normaliseReference('   ')).toBeNull();
  });
});

describe('enum mirror', () => {
  it('matches schema.prisma exactly', () => {
    const schema = readFileSync(resolve(__dirname, '../../database/prisma/schema.prisma'), 'utf8');
    const blocks = new Map<string, string[]>();
    for (const m of schema.matchAll(/enum (\w+) \{([^}]*)\}/g)) {
      blocks.set(m[1]!, m[2]!.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')));
    }
    const pairs: Array<[string, readonly string[]]> = [
      ['PlatformRole', enums.PLATFORM_ROLES],
      ['OrgRole', enums.ORG_ROLES],
      ['UserStatus', enums.USER_STATUSES],
      ['OrganizationStatus', enums.ORGANIZATION_STATUSES],
      ['BillingCycle', enums.BILLING_CYCLES],
      ['SubscriptionStatus', enums.SUBSCRIPTION_STATUSES],
      ['RiderStatus', enums.RIDER_STATUSES],
      ['MotorbikeStatus', enums.MOTORBIKE_STATUSES],
      ['MotorbikeCondition', enums.MOTORBIKE_CONDITIONS],
      ['AssignmentType', enums.ASSIGNMENT_TYPES],
      ['RemittanceFrequency', enums.REMITTANCE_FREQUENCIES],
      ['ObligationStatus', enums.OBLIGATION_STATUSES],
      ['PaymentStatus', enums.PAYMENT_STATUSES],
      ['PaymentMethod', enums.PAYMENT_METHODS],
      ['PaymentSource', enums.PAYMENT_SOURCES],
      ['AdjustmentType', enums.ADJUSTMENT_TYPES],
      ['DisputeStatus', enums.DISPUTE_STATUSES],
      ['AttendanceStatus', enums.ATTENDANCE_STATUSES],
      ['AttendanceSource', enums.ATTENDANCE_SOURCES],
      ['LeaveStatus', enums.LEAVE_STATUSES],
      ['SickOffStatus', enums.SICK_OFF_STATUSES],
      ['FileSensitivity', enums.FILE_SENSITIVITIES],
      ['RiderDocumentType', enums.RIDER_DOCUMENT_TYPES],
      ['MotorbikeDocumentType', enums.MOTORBIKE_DOCUMENT_TYPES],
      ['MaintenanceType', enums.MAINTENANCE_TYPES],
      ['MaintenanceStatus', enums.MAINTENANCE_STATUSES],
      ['ExpenseCategory', enums.EXPENSE_CATEGORIES],
      ['IncidentType', enums.INCIDENT_TYPES],
      ['IncidentSeverity', enums.INCIDENT_SEVERITIES],
      ['IncidentStatus', enums.INCIDENT_STATUSES],
    ];
    for (const [name, values] of pairs) {
      expect(blocks.get(name), name).toEqual([...values]);
    }
  });
});
