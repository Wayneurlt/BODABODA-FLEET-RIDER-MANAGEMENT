<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Bell, CheckCheck } from 'lucide-vue-next';
import type { NotificationDto, NotificationList } from '@endeshapay/shared';

const props = withDefaults(defineProps<{ endpoint: '/org/notifications' | '/me/notifications'; allHref?: string; tone?: 'default' | 'onDark' }>(), { tone: 'default' });
const emit = defineEmits<{ open: [n: NotificationDto] }>();
const api = useApi();
const open = ref(false);
const loading = ref(false);
const items = ref<NotificationDto[]>([]);
const unread = ref(0);
const root = ref<HTMLElement | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;

async function load() {
  try {
    loading.value = !items.value.length;
    const res = await api.get<NotificationList>(props.endpoint, { pageSize: 8 });
    items.value = res.data;
    unread.value = res.unread;
  } catch {
    /* offline or logged out; keep last state */
  } finally {
    loading.value = false;
  }
}
async function markAll() {
  await api.post(`${props.endpoint}/read-all`).catch(() => undefined);
  items.value = items.value.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() }));
  unread.value = 0;
}
async function pick(n: NotificationDto) {
  if (!n.readAt) {
    await api.post(`${props.endpoint}/${n.id}/read`).catch(() => undefined);
    n.readAt = new Date().toISOString();
    unread.value = Math.max(0, unread.value - 1);
  }
  open.value = false;
  emit('open', n);
}
function onDoc(e: MouseEvent) {
  if (root.value && !root.value.contains(e.target as Node)) open.value = false;
}
watch(open, (v) => {
  if (v) {
    void load();
    document.addEventListener('mousedown', onDoc);
  } else document.removeEventListener('mousedown', onDoc);
});
function onPush() {
  void load();
}
// Home-screen icon badge (installed app, where supported) follows the unread count.
watch(unread, (n) => {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  void (n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => undefined);
});
onMounted(() => {
  window.addEventListener('bm:push', onPush);
  void load();
  timer = setInterval(() => void load(), 60_000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('bm:push', onPush);
  document.removeEventListener('mousedown', onDoc);
});
defineExpose({ refresh: load });
</script>

<template>
  <div ref="root" class="relative">
    <button
      type="button"
      :class="['relative flex size-10 items-center justify-center rounded-full transition', tone === 'onDark' ? 'bg-white/15 text-white hover:bg-white/25' : 'text-ink-muted hover:bg-field hover:text-ink']"
      :aria-label="unread ? `Notifications, ${unread} unread` : 'Notifications'"
      @click="open = !open"
    >
      <Bell :size="20" />
      <span v-if="unread" class="absolute top-1 right-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-[18px] text-surface ring-2 ring-surface">{{ unread > 99 ? '99+' : unread }}</span>
    </button>
    <Transition enter-from-class="opacity-0 -translate-y-1" enter-active-class="transition duration-150" leave-to-class="opacity-0" leave-active-class="transition duration-100">
      <div v-if="open" class="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-40 rounded-[16px] border border-line bg-surface shadow-pop sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96">
        <div class="flex items-center justify-between border-b border-line px-4 py-3">
          <p class="text-body font-bold text-ink">Notifications</p>
          <button v-if="unread" type="button" class="-my-2 inline-flex min-h-11 items-center gap-1 text-small font-semibold text-brand-700 sm:min-h-0 hover:text-brand-900 dark:text-brand-300" @click="markAll">
            <CheckCheck :size="15" /> Mark all read
          </button>
        </div>
        <div class="max-h-[60dvh] overflow-y-auto">
          <div v-if="loading" class="space-y-3 p-4">
            <div v-for="i in 3" :key="i" class="bm-skeleton h-10" />
          </div>
          <BmEmptyState v-else-if="!items.length" compact title="You're all caught up" description="New payments, requests and reminders appear here." />
          <button
            v-for="n in items"
            v-else
            :key="n.id"
            type="button"
            class="flex w-full gap-3 border-b border-line px-4 py-3 text-left last:border-0 hover:bg-hover"
            @click="pick(n)"
          >
            <span :class="['mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand-500']" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span :class="['block text-small text-ink', n.readAt ? 'font-medium' : 'font-bold']">{{ n.title }}</span>
              <span class="mt-0.5 block text-small text-ink-muted">{{ n.body }}</span>
              <span class="mt-1 block text-caption text-ink-faint"><BmDate :value="n.createdAt" format="relative" /></span>
            </span>
          </button>
        </div>
        <NuxtLink v-if="allHref" :to="allHref" class="block border-t border-line px-4 py-3 text-center text-small font-semibold text-brand-700 hover:bg-hover dark:text-brand-300" @click="open = false">See all notifications</NuxtLink>
      </div>
    </Transition>
  </div>
</template>
