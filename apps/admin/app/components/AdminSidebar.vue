<script setup lang="ts">
import { Building2, CreditCard, LayoutDashboard, Layers, MessageSquareText, ScrollText, Settings, ShieldAlert, Users } from 'lucide-vue-next';

/** Console navigation on the shared BmSidebar (fixed aside on laptops, drawer on phones). */
defineEmits<{ navigate: [] }>();
const auth = useAuthStore();

const groups = [
  {
    label: 'Platform',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard },
      { to: '/organizations', label: 'Organisations', icon: Building2 },
      { to: '/users', label: 'Users', icon: Users },
    ],
  },
  {
    label: 'Billing',
    items: [
      { to: '/subscriptions', label: 'Subscriptions', icon: CreditCard },
      { to: '/plans', label: 'Pricing', icon: Layers },
    ],
  },
  {
    label: 'Security',
    items: [
      { to: '/audit', label: 'Audit log', icon: ScrollText },
      { to: '/security', label: 'Security events', icon: ShieldAlert },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/messages', label: 'Texts & emails', icon: MessageSquareText },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];
const roleLabel = computed(() => (auth.role === 'SUPER_ADMIN' ? 'Super admin' : auth.role === 'SUPPORT' ? 'Support · read-only' : 'Staff'));
</script>

<template>
  <BmSidebar :groups="groups" label="Console" @navigate="$emit('navigate')">
    <template #brand>
      <NuxtLink to="/" aria-label="Overview" @click="$emit('navigate')"><BmWordmark tone="light" size="sm" /></NuxtLink>
      <span class="ml-auto rounded-full bg-white/15 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white">Console</span>
    </template>
    <template #identity>
      <NuxtLink to="/change-password" class="flex items-center gap-2.5 rounded-2xl bg-white/10 px-2.5 py-2 transition hover:bg-white/15" @click="$emit('navigate')">
        <BmAvatar :name="auth.user?.fullName ?? 'Admin'" size="sm" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-small font-bold text-white">{{ auth.user?.fullName }}</span>
          <span class="block truncate text-caption text-white/70">{{ roleLabel }}</span>
        </span>
      </NuxtLink>
    </template>
  </BmSidebar>
</template>
