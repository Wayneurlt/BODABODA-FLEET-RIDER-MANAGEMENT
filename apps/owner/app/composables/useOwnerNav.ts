import type { Component } from 'vue';
import type { OptionalFeature } from '@endeshapay/shared';
import {
  Banknote,
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  CreditCard,
  Ellipsis,
  House,
  MapPin,
  Megaphone,
  Motorbike,
  Plus,
  Receipt,
  Settings,
  ShieldAlert,
  UserPlus,
  Users,
  Wallet,
  Wrench,
} from 'lucide-vue-next';

export interface OwnerNavItem {
  to: string;
  label: string;
  icon: Component;
  badge?: () => number;
  description?: string;
  /** Hidden when the owner switches this off under Settings → What I use. */
  feature?: OptionalFeature;
}

export interface OwnerSection {
  key: 'today' | 'money' | 'fleet' | 'more';
  label: string;
  items: OwnerNavItem[];
}

/**
 * One navigation model for every owner surface: the desktop sidebar, the phone tab bar
 * (Today · Money · New · Fleet · More), the section switchers at the top of pages and /more.
 */
export function useOwnerNav() {
  const route = useRoute();
  const { counts } = usePendingCounts();
  const { org } = useOrg();

  const hidden = computed(() => new Set<string>(org.value?.settings.hiddenFeatures ?? []));
  const visible = (items: OwnerNavItem[]) => items.filter((i) => !i.feature || !hidden.value.has(i.feature));

  const allSections: OwnerSection[] = [
    {
      key: 'today',
      label: 'Today',
      items: [{ to: '/', label: 'Today', icon: House, badge: () => counts.value.payments + counts.value.requests, description: 'What needs you now' }],
    },
    {
      key: 'money',
      label: 'Money',
      items: [
        { to: '/payments', label: 'Payments', icon: Wallet, badge: () => counts.value.payments, description: 'Confirm what riders sent' },
        { to: '/expenses', label: 'Expenses', icon: Receipt, description: 'Money going out', feature: 'expenses' },
        { to: '/reports', label: 'Reports', icon: ChartColumn, description: 'Collections, balances, profit' },
      ],
    },
    {
      key: 'fleet',
      label: 'Fleet',
      items: [
        { to: '/riders', label: 'Riders', icon: Users, description: 'People, bikes and what they owe' },
        { to: '/motorbikes', label: 'Bikes', icon: Motorbike, description: 'Bikes, documents, performance' },
        { to: '/tracking', label: 'Map', icon: MapPin, description: 'Where your bikes are', feature: 'tracking' },
        { to: '/attendance', label: 'Attendance', icon: CalendarCheck, description: 'Who worked each day', feature: 'attendance' },
      ],
    },
    {
      key: 'more',
      label: 'More',
      items: [
        { to: '/leave', label: 'Days off', icon: CalendarClock, badge: () => counts.value.requests, description: 'Leave and sick days' },
        { to: '/maintenance', label: 'Maintenance', icon: Wrench, description: 'Services and repairs', feature: 'maintenance' },
        { to: '/incidents', label: 'Incidents', icon: ShieldAlert, description: 'Accidents, offences, damage', feature: 'incidents' },
        { to: '/announcements', label: 'Messages', icon: Megaphone, description: 'Message all riders', feature: 'announcements' },
        { to: '/billing', label: 'Billing', icon: CreditCard, description: 'Pay for your bikes' },
        { to: '/settings', label: 'Settings', icon: Settings, description: 'Business, rules and what you use' },
      ],
    },
  ];

  /** Pages that live in a section without being in its menu (reached from inside it). */
  const extraPaths: Record<OwnerSection['key'], string[]> = { today: [], money: [], fleet: ['/assignments'], more: ['/notifications', '/change-password'] };

  const sections = computed(() => allSections.map((s) => ({ ...s, items: visible(s.items) })).filter((s) => s.items.length));
  /** Sidebar groups (same shape the sidebar always used). */
  const groups = computed(() => sections.value.map((s) => ({ label: s.label, items: s.items })));

  function sectionOf(path: string): OwnerSection['key'] {
    if (path === '/') return 'today';
    const hit = allSections.find(
      (s) => s.key !== 'today' && [...s.items.map((i) => i.to), ...extraPaths[s.key]].some((p) => path === p || path.startsWith(`${p}/`)),
    );
    return hit?.key ?? 'more';
  }
  const currentSection = computed(() => sections.value.find((s) => s.key === sectionOf(route.path)) ?? null);

  const tabs = computed<Array<OwnerNavItem & { fab?: boolean; section?: OwnerSection['key'] }>>(() => [
    { to: '/', label: 'Today', icon: House, section: 'today', badge: () => counts.value.payments + counts.value.requests },
    { to: '/payments', label: 'Money', icon: Wallet, section: 'money' },
    { to: '', label: 'New', icon: Plus, fab: true },
    { to: '/riders', label: 'Fleet', icon: Motorbike, section: 'fleet' },
    { to: '/more', label: 'More', icon: Ellipsis, section: 'more', badge: () => counts.value.requests },
  ]);

  /** Everything behind the More tab on phones. */
  const moreGroups = computed(() => sections.value.filter((s) => s.key !== 'today').map((s) => ({ label: s.label, items: s.items })));

  /** The "New" button: the things an owner adds most. */
  const quickItems = computed(() =>
    [
      { key: 'payment', label: 'Record a cash payment', icon: Banknote, to: '/payments?record=1' },
      { key: 'rider', label: 'Add a rider', icon: UserPlus, to: '/riders/new' },
      { key: 'bike', label: 'Add a motorbike', icon: Motorbike, to: '/motorbikes/new' },
      { key: 'expense', label: 'Record an expense', icon: Receipt, to: '/expenses?new=1', feature: 'expenses' as const },
      { key: 'message', label: 'Message all riders', icon: Megaphone, to: '/announcements', feature: 'announcements' as const },
      { key: 'incident', label: 'Report an incident', icon: ShieldAlert, to: '/incidents?new=1', feature: 'incidents' as const },
    ].filter((i) => !i.feature || !hidden.value.has(i.feature)),
  );

  function isActive(to: string) {
    if (to === '/') return route.path === '/';
    if (to === '/more') return sectionOf(route.path) === 'more' && route.path !== '/';
    const tab = tabs.value.find((t) => t.to === to && t.section);
    if (tab?.section && (to === '/payments' || to === '/riders')) return sectionOf(route.path) === tab.section;
    return route.path === to || route.path.startsWith(`${to}/`);
  }

  function isHidden(feature: OptionalFeature) {
    return hidden.value.has(feature);
  }

  return { groups, sections, currentSection, tabs, moreGroups, quickItems, isActive, isHidden };
}
