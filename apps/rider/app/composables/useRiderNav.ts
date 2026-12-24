import { Bell, CalendarDays, HandCoins, Home, ReceiptText, UserRound, Wrench } from 'lucide-vue-next';
import type { Component } from 'vue';

export interface RiderNavItem {
  to: string;
  label: string;
  icon: Component;
  match: (path: string) => boolean;
  badge?: () => number;
}

const isDayOff = (p: string) => p.startsWith('/leave') || p.startsWith('/sick-off') || p.startsWith('/time-off');

/**
 * Laptop sidebar. Phones use RiderTabBar (Home, History, I've paid, Me); both reach the same pages
 * with the same names, so a rider who learns one learns both.
 */
export function useRiderNav() {
  const { data } = useRiderDashboard();
  const groups: Array<{ label: string; items: RiderNavItem[] }> = [
    {
      label: 'Money',
      items: [
        { to: '/', label: 'Home', icon: Home, match: (p) => p === '/' },
        { to: '/pay', label: "I've paid", icon: HandCoins, match: (p) => p === '/pay' },
        { to: '/payments', label: 'History', icon: ReceiptText, match: (p) => p.startsWith('/payments') },
      ],
    },
    {
      label: 'Me',
      items: [
        { to: '/leave', label: 'Days off', icon: CalendarDays, match: isDayOff },
        { to: '/bike', label: 'My bike', icon: Wrench, match: (p) => p.startsWith('/bike') },
        {
          to: '/notifications',
          label: 'Messages',
          icon: Bell,
          match: (p) => p.startsWith('/notifications') || p.startsWith('/announcements'),
          badge: () => data.value?.unreadNotifications ?? 0,
        },
        { to: '/profile', label: 'My account', icon: UserRound, match: (p) => p.startsWith('/profile') },
      ],
    },
  ];
  return { groups };
}
