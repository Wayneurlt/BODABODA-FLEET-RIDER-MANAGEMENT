<script setup lang="ts">
import { BellOff, CheckCheck } from 'lucide-vue-next';
import type { NotificationDto, NotificationList } from '@endeshapay/shared';

definePageMeta({ title: 'Messages', back: '/profile' });
useHead({ title: 'Notifications · EndeshaPay Rider' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const { refresh: refreshDashboard } = useRiderDashboard();

const items = ref<NotificationDto[]>([]);
const unread = ref(0);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(true);
const error = ref<string | null>(null);

async function load(reset = true) {
  loading.value = true;
  error.value = null;
  try {
    const next = reset ? 1 : page.value + 1;
    const r = await api.get<NotificationList>('/me/notifications', { page: next, pageSize: 30 });
    items.value = reset ? r.data : [...items.value, ...r.data];
    unread.value = r.unread;
    page.value = next;
    hasMore.value = r.meta.page * r.meta.pageSize < r.meta.total;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load notifications.';
  } finally {
    loading.value = false;
  }
}
onMounted(() => load());

const routes: Record<string, string> = {
  PaymentObligation: '/pay',
  Payment: '/payments',
  LeaveRequest: '/leave',
  SickOffRequest: '/sick-off',
  Announcement: '/announcements',
};

async function open(n: NotificationDto) {
  if (!n.readAt) {
    n.readAt = new Date().toISOString();
    unread.value = Math.max(0, unread.value - 1);
    api.post(`/me/notifications/${n.id}/read`, {}).then(() => refreshDashboard({ force: true })).catch(() => undefined);
  }
  const to = n.entityType ? routes[n.entityType] : undefined;
  if (to) await navigateTo(to);
}

async function readAll() {
  try {
    await api.post('/me/notifications/read-all', {});
    const now = new Date().toISOString();
    items.value.forEach((n) => (n.readAt ??= now));
    unread.value = 0;
    refreshDashboard({ force: true });
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not mark as read.');
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <p class="text-body text-ink-muted">{{ unread ? `${unread} unread` : 'All caught up' }}</p>
      <BmButton v-if="unread" variant="ghost" size="sm" @click="readAll"><CheckCheck class="size-4" aria-hidden="true" /> Mark all read</BmButton>
    </div>
    <BmPushCard who="payment reminders and your boss's answers" />
    <BmSkeleton v-if="loading && !items.length" class="h-20 rounded-card" />
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load()">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!items.length" :icon="BellOff" title="No notifications" description="We'll tell you here when your boss confirms a payment or answers a request." />
    <ul v-else class="flex flex-col gap-2">
      <li v-for="n in items" :key="n.id">
        <button
          type="button"
          class="flex w-full gap-3 rounded-card border p-4 text-left transition-colors hover:bg-hover"
          :class="n.readAt ? 'border-line bg-surface' : 'border-brand-200 bg-brand-50'"
          @click="open(n)"
        >
          <span class="mt-1.5 size-2.5 shrink-0 rounded-full" :class="n.readAt ? 'bg-transparent' : 'bg-lime'" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block font-bold">{{ n.title }}</span>
            <span class="block text-body text-ink-muted">{{ n.body }}</span>
            <span class="mt-1 block text-small text-ink-faint">{{ fmt.relative(n.createdAt) }}</span>
          </span>
          <span v-if="!n.readAt" class="sr-only">Unread</span>
        </button>
      </li>
    </ul>
    <BmButton v-if="hasMore" variant="secondary" size="lg" block :loading="loading" @click="load(false)">Show more</BmButton>
  </div>
</template>
