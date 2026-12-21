import type { Component } from 'vue';
import {
  ArrowRightLeft,
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  Ellipsis,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Motorbike,
  Receipt,
  Settings,
  ShieldAlert,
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
}

/**
 * One navigation model for the three owner surfaces: the desktop sidebar, the phone
 * bottom tab bar (Overview · Payments · Riders · Attendance · More) and the /more page.
 */
export function useOwnerNav() {
  const route = useRoute();
  const { counts } = usePendingCounts();

  const groups: Array<{ label: string; items: OwnerNavItem[] }> = [
    {
      label: 'Business',
      items: [
        { to: '/', label: 'Overview', icon: LayoutDashboard },
        { to: '/payments', label: 'Payments', icon: Wallet, badge: () => counts.value.payments, description: 'Approve what riders sent' },
        { to: '/reports', label: 'Reports', icon: ChartColumn, description: 'Collections, balances, profit' },
      ],
    },
    {
      label: 'People',
      items: [
        { to: '/riders', label: 'Riders', icon: Users },
        { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
        { to: '/leave', label: 'Leave & sick-off', icon: CalendarClock, badge: () => counts.value.requests, description: 'Requests waiting for you' },
      ],
    },
    {
      label: 'Fleet',
      items: [
        { to: '/tracking', label: 'Tracking', icon: MapPin, description: 'Where your bikes are' },
        { to: '/motorbikes', label: 'Motorbikes', icon: Motorbike, description: 'Bikes, documents, performance' },
        { to: '/assignments', label: 'Assignments', icon: ArrowRightLeft, description: 'Who rides which bike' },
        { to: '/maintenance', label: 'Maintenance', icon: Wrench, description: 'Services and repairs' },
        { to: '/expenses', label: 'Expenses', icon: Receipt, description: 'Money going out' },
        { to: '/incidents', label: 'Incidents', icon: ShieldAlert, description: 'Accidents, offences, damage' },
      ],
    },
    {
      label: 'Organisation',
      items: [
        { to: '/announcements', label: 'Announcements', icon: Megaphone, description: 'Message all riders' },
        { to: '/settings', label: 'Settings', icon: Settings, description: 'Business profile and rules' },
      ],
    },
  ];

  const TAB_PATHS = ['/', '/payments', '/riders', '/attendance'];
  const tabs: OwnerNavItem[] = [
    ...TAB_PATHS.map((p) => groups.flatMap((g) => g.items).find((i) => i.to === p)!),
    { to: '/more', label: 'More', icon: Ellipsis, badge: () => counts.value.requests },
  ];
  /** Everything that lives behind the More tab. */
  const moreGroups = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !TAB_PATHS.includes(i.to)) }))
    .filter((g) => g.items.length);

  function isActive(to: string) {
    if (to === '/') return route.path === '/';
    if (to === '/more') {
      const inTab = TAB_PATHS.some((p) => p !== '/' && (route.path === p || route.path.startsWith(`${p}/`)));
      return route.path !== '/' && !inTab;
    }
    return route.path === to || route.path.startsWith(`${to}/`);
  }

  return { groups, tabs, moreGroups, isActive };
}
