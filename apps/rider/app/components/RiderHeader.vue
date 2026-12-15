<script setup lang="ts">
import { Bell, ChevronLeft } from 'lucide-vue-next';
import { initials } from '@bodamanager/shared';

/**
 * Brand-gradient header. Large greeting on top-level screens, collapsing to a
 * 56px bar on scroll; sub-screens get a back button and a title instead.
 */
const props = defineProps<{ title?: string; back?: string | boolean }>();

const auth = useAuthStore();
const { data: dash } = useRiderDashboard();
const text = useRiderText();
const router = useRouter();

const collapsed = ref(false);
function onScroll() {
  collapsed.value = window.scrollY > 48;
}
onMounted(() => {
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
});
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll));

const name = computed(() => auth.user?.fullName ?? dash.value?.rider.fullName ?? '');
const unread = computed(() => dash.value?.unreadNotifications ?? 0);
const greeting = computed(() => `Habari, ${text.firstName(name.value)}`);

function goBack() {
  if (typeof props.back === 'string') router.push(props.back);
  else if (window.history.length > 1) router.back();
  else router.push('/');
}
</script>

<template>
  <header
    class="rider-night sticky top-0 z-20 overflow-hidden rounded-b-[24px] text-white shadow-[0_8px_24px_rgb(20_26_46/0.25)] transition-[padding] duration-200"
    :class="collapsed || props.title ? 'pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]' : 'pb-6 pt-[calc(env(safe-area-inset-top)+1.25rem)]'"
  >
    <svg class="pointer-events-none absolute -right-10 -top-10 size-48 opacity-20" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="90" fill="#fb8a3c" />
    </svg>
    <div class="relative flex items-center gap-3 px-5">
      <button
        v-if="props.back"
        type="button"
        class="-ml-2 flex size-11 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-lime"
        aria-label="Go back"
        @click="goBack"
      >
        <ChevronLeft class="size-6" aria-hidden="true" />
      </button>
      <NuxtLink
        v-else
        to="/profile"
        class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-500 text-body font-bold text-white ring-2 ring-white/20"
        aria-label="My profile"
      >
        {{ initials(name || 'R') }}
      </NuxtLink>

      <div class="min-w-0 flex-1">
        <p v-if="props.title" class="truncate text-h2 font-bold">{{ props.title }}</p>
        <template v-else>
          <p class="truncate font-bold transition-all" :class="collapsed ? 'text-h3' : 'text-h2'">{{ greeting }}</p>
          <p v-if="!collapsed && dash?.organization.name" class="truncate text-small text-white/75">
            {{ dash.organization.name }}
          </p>
        </template>
      </div>

      <NuxtLink
        to="/notifications"
        class="relative flex size-11 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-lime"
        :aria-label="unread ? `Notifications, ${unread} unread` : 'Notifications'"
      >
        <Bell class="size-6" aria-hidden="true" />
        <span
          v-if="unread"
          class="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] leading-none font-bold text-white ring-2 ring-[#141a2e]"
        >
          {{ unread > 9 ? '9+' : unread }}
        </span>
      </NuxtLink>
    </div>
    <div v-if="$slots.default && !collapsed" class="relative mt-4 px-5">
      <slot />
    </div>
  </header>
</template>
