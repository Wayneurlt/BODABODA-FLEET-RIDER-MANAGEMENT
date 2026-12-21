import type { Component } from 'vue';
import {
  Ban,
  CircleCheck,
  CircleDot,
  CirclePause,
  CircleSlash,
  CircleX,
  Clock,
  HeartPulse,
  Hourglass,
  Info,
  MessageCircle,
  RotateCcw,
  Siren,
  TriangleAlert,
  Wrench,
} from 'lucide-vue-next';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';
export type StatusKind =
  | 'payment'
  | 'obligation'
  | 'rider'
  | 'motorbike'
  | 'leave'
  | 'sickoff'
  | 'attendance'
  | 'incident'
  | 'severity'
  | 'maintenance'
  | 'organization'
  | 'subscription'
  | 'user'
  | 'dispute'
  | 'assignment';

export interface StatusMeta {
  label: string;
  tone: Tone;
  icon: Component;
}

type Entry = [label: string, tone: Tone, icon: Component, riderLabel?: string];

const MAP: Record<StatusKind, Record<string, Entry>> = {
  payment: {
    PENDING: ['To confirm', 'warning', Clock, 'Waiting for boss'],
    APPROVED: ['Confirmed', 'success', CircleCheck, 'Boss confirmed'],
    REJECTED: ['Said no', 'danger', CircleX, 'Boss said no'],
    DISPUTED: ['Rider disagrees', 'info', MessageCircle, 'Being checked'],
    REVERSED: ['Reversed', 'neutral', RotateCcw, 'Cancelled by boss'],
  },
  obligation: {
    OPEN: ['Not paid', 'danger', CircleDot, 'Not paid'],
    PARTIALLY_SETTLED: ['Part paid', 'warning', Hourglass, 'Part paid'],
    SETTLED: ['Paid', 'success', CircleCheck, 'Paid'],
    WAIVED: ['Waived', 'neutral', CircleSlash, 'Not required'],
  },
  rider: {
    ACTIVE: ['Active', 'success', CircleCheck],
    INACTIVE: ['Inactive', 'neutral', CirclePause],
    ON_LEAVE: ['On leave', 'warning', Clock],
    SICK_OFF: ['Sick-off', 'info', HeartPulse],
    SUSPENDED: ['Suspended', 'danger', Ban],
    TERMINATED: ['Terminated', 'neutral', CircleX],
  },
  motorbike: {
    ACTIVE: ['Active', 'success', CircleCheck],
    INACTIVE: ['Inactive', 'neutral', CirclePause],
    UNDER_MAINTENANCE: ['In the garage', 'warning', Wrench],
    UNASSIGNED: ['Unassigned', 'info', CircleDot],
    SOLD: ['Sold', 'neutral', CircleSlash],
    RETIRED: ['Retired', 'neutral', CircleSlash],
  },
  leave: {
    PENDING: ['To answer', 'warning', Clock, 'Waiting for boss'],
    APPROVED: ['Approved', 'success', CircleCheck, 'Boss said yes'],
    REJECTED: ['Rejected', 'danger', CircleX, 'Boss said no'],
    CANCELLED: ['Cancelled', 'neutral', CircleSlash],
  },
  sickoff: {
    PENDING: ['To answer', 'warning', Clock, 'Waiting for boss'],
    CLARIFICATION_REQUESTED: ['Question sent', 'info', MessageCircle, 'Boss has a question'],
    APPROVED: ['Approved', 'success', CircleCheck, 'Boss said yes'],
    REJECTED: ['Rejected', 'danger', CircleX, 'Boss said no'],
    CLOSED: ['Returned', 'neutral', CircleCheck, 'Back at work'],
    CANCELLED: ['Cancelled', 'neutral', CircleSlash],
  },
  attendance: {
    PRESENT: ['Present', 'success', CircleCheck],
    ABSENT: ['Absent', 'danger', CircleX],
    APPROVED_LEAVE: ['On leave', 'warning', Clock],
    SICK_OFF: ['Sick-off', 'info', HeartPulse],
    REST_DAY: ['Rest day', 'neutral', CirclePause],
    SUSPENDED: ['Suspended', 'danger', Ban],
  },
  incident: {
    OPEN: ['Open', 'danger', CircleDot],
    UNDER_REVIEW: ['Under review', 'warning', Hourglass],
    RESOLVED: ['Resolved', 'success', CircleCheck],
  },
  severity: {
    LOW: ['Low', 'neutral', Info],
    MEDIUM: ['Medium', 'warning', TriangleAlert],
    HIGH: ['High', 'danger', TriangleAlert],
    CRITICAL: ['Critical', 'danger', Siren],
  },
  maintenance: {
    SCHEDULED: ['Scheduled', 'info', Clock],
    IN_PROGRESS: ['In progress', 'warning', Wrench],
    COMPLETED: ['Completed', 'success', CircleCheck],
    CANCELLED: ['Cancelled', 'neutral', CircleSlash],
  },
  organization: {
    TRIAL: ['Trial', 'info', Hourglass],
    ACTIVE: ['Active', 'success', CircleCheck],
    SUSPENDED: ['Suspended', 'danger', Ban],
    DEACTIVATED: ['Deactivated', 'neutral', CircleSlash],
  },
  subscription: {
    TRIALING: ['Trialing', 'info', Hourglass],
    ACTIVE: ['Active', 'success', CircleCheck],
    PAST_DUE: ['Past due', 'warning', TriangleAlert],
    EXPIRED: ['Expired', 'danger', CircleX],
    CANCELLED: ['Cancelled', 'neutral', CircleSlash],
  },
  user: {
    PENDING_ACTIVATION: ['Pending activation', 'warning', Clock],
    ACTIVE: ['Active', 'success', CircleCheck],
    DISABLED: ['Disabled', 'neutral', Ban],
  },
  dispute: {
    OPEN: ['Open', 'info', MessageCircle],
    RESOLVED_APPROVED: ['Resolved: approved', 'success', CircleCheck],
    RESOLVED_UPHELD: ['Resolved: rejection upheld', 'neutral', CircleX],
  },
  assignment: {
    ACTIVE: ['Active', 'success', CircleCheck],
    ENDED: ['Ended', 'neutral', CircleSlash],
  },
};

/** Human label, tone and icon for any domain status. Status is never colour alone. */
export function statusMeta(kind: StatusKind, status: string | null | undefined, audience: 'owner' | 'rider' = 'owner'): StatusMeta {
  const entry = status ? MAP[kind]?.[status] : undefined;
  if (!entry) {
    const label = status ? status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ') : '—';
    return { label, tone: 'neutral', icon: CircleDot };
  }
  const [label, tone, icon, riderLabel] = entry;
  return { label: audience === 'rider' && riderLabel ? riderLabel : label, tone, icon };
}

export function useStatusMeta(kind: StatusKind, status: string | null | undefined, audience: 'owner' | 'rider' = 'owner'): StatusMeta {
  return statusMeta(kind, status, audience);
}
