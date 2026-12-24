<script setup lang="ts">
import { Bell, CheckCheck, TriangleAlert } from 'lucide-vue-next';
import type { NotificationDto, NotificationList } from '@endeshapay/shared';

useHead({ title: 'Notifications' });

const api = useApi();
const router = useRouter();
const toast = useToast();

const page = ref(1);
const show = ref<'all' | 'unread'>('all');
const unreadOnly = computed(() => show.value === 'unread');
watch(show, () => (page.value = 1));
const list = useApiQuery(() => api.get<NotificationList>('/org/notifications', { page: page.value, pageSize: 25, unread: unreadOnly.value ? 'true' : undefined }), {
  watch: [page, unreadOnly],
});

const marking = ref(false);
async function markAll() {
  marking.value = true;
  try {
    await api.post('/org/notifications/read-all');
    await list.refresh();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    marking.value = false;
  }
}

const ROUTES: Record<string, string> = { DailySummary: '/', Payment: '/payments', LeaveRequest: '/leave', SickOffRequest: '/leave?tab=sickoff', Motorbike: '/motorbikes', Rider: '/riders', Incident: '/incidents', MaintenanceSchedule: '/maintenance', MaintenanceRecord: '/maintenance' };
async function open(n: NotificationDto) {
  if (!n.readAt) {
    n.readAt = new Date().toISOString();
    void api.post(`/org/notifications/${n.id}/read`).catch(() => undefined);
  }
  const base = n.entityType ? ROUTES[n.entityType] : undefined;
  if (!base) return;
  if ((n.entityType === 'Motorbike' || n.entityType === 'Rider') && n.entityId) return void router.push(`${base}/${n.entityId}`);
  if (n.entityType === 'Payment' && n.entityId) return void router.push({ path: '/payments', query: { tab: 'all', open: n.entityId } });
  void router.push(base);
}
</script>

<template>
  <div class="max-w-5xl">
    <BmPageHeader title="Notifications" :description="list.data.value ? `${list.data.value.unread} unread` : undefined">
      <template #actions>
        <BmButton v-if="list.data.value?.unread" variant="secondary" :icon="CheckCheck" :loading="marking" @click="markAll">Mark all read</BmButton>
      </template>
    </BmPageHeader>

    <BmPushCard class="mb-4" who="rider payments, requests and incidents" />

    <BmSegmented
      v-model="show"
      class="mb-4"
      aria-label="Show"
      :options="[
        { value: 'all', label: 'All', tone: 'neutral' },
        { value: 'unread', label: 'Unread', tone: 'warning' },
      ]"
    />

    <BmCard padding="none">
      <div v-if="list.pending.value && !list.data.value" class="space-y-3 p-5"><div v-for="i in 5" :key="i" class="bm-skeleton h-14" /></div>
      <BmEmptyState v-else-if="list.error.value && !list.data.value" :icon="TriangleAlert" title="Couldn't load notifications" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
      <BmEmptyState v-else-if="!list.data.value?.data.length" :icon="Bell" title="You're all caught up" description="New payments, requests and reminders appear here." />
      <ul v-else :class="['divide-y divide-line', list.pending.value ? 'opacity-60' : '']">
        <li v-for="n in list.data.value.data" :key="n.id">
          <button type="button" class="flex min-h-16 w-full gap-3 px-4 py-3.5 text-left hover:bg-hover sm:px-5" @click="open(n)">
            <span :class="['mt-2 size-2.5 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand-500']" :aria-label="n.readAt ? undefined : 'Unread'" />
            <span class="min-w-0 flex-1">
              <span :class="['block text-body text-ink', n.readAt ? 'font-medium' : 'font-bold']">{{ n.title }}</span>
              <span class="mt-0.5 block break-words text-small text-ink-muted">{{ n.body }}</span>
              <span class="mt-1 block text-caption text-ink-faint"><BmDate :value="n.createdAt" format="relative" /></span>
            </span>
          </button>
        </li>
      </ul>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>
  </div>
</template>
