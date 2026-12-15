import { CalendarDays, Home, Megaphone, Bell, Plus, ReceiptText, Thermometer, UserRound } from 'lucide-vue-next';
import type { Component } from 'vue';

export interface RiderNavItem {
  to: string;
  label: string;
  icon: Component;
  match: (path: string) => boolean;
  badge?: () => number;
}

/**
 * Laptop sidebar navigation, grouped like the owner dashboard. Phones keep RiderTabBar
 * (Home, Payments, I've paid, Leave, Profile), which reaches the same pages.
 */
export function useRiderNav() {
  const { data } = useRiderDashboard();
  const groups: Array<{ label: string; items: RiderNavItem[] }> = [
    {
      label: 'Money',
      items: [
        { to: '/', label: 'Home', icon: Home, match: (p) => p === '/' },
        { to: '/payments', label: 'My payments', icon: ReceiptText, match: (p) => p.startsWith('/payments') },
        { to: '/pay', label: "I've paid", icon: Plus, match: (p) => p === '/pay' },
      ],
    },
    {
      label: 'Time off',
      items: [
        { to: '/leave', label: 'Leave', icon: CalendarDays, match: (p) => p.startsWith('/leave') },
        { to: '/sick-off', label: 'Sick-off', icon: Thermometer, match: (p) => p.startsWith('/sick-off') },
      ],
    },
    {
      label: 'Updates',
      items: [
        { to: '/announcements', label: 'Messages from boss', icon: Megaphone, match: (p) => p.startsWith('/announcements') },
        { to: '/notifications', label: 'Notifications', icon: Bell, match: (p) => p.startsWith('/notifications'), badge: () => data.value?.unreadNotifications ?? 0 },
      ],
    },
    {
      label: 'Account',
      items: [{ to: '/profile', label: 'Profile', icon: UserRound, match: (p) => p.startsWith('/profile') }],
    },
  ];
  return { groups };
}
