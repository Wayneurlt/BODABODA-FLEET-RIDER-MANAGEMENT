<script setup lang="ts">
import { Bike } from 'lucide-vue-next';

/** Laptop sidebar (lg and up) on the shared BmSidebar; navy/orange come from rider.css. */
const auth = useAuthStore();
const { data: dash } = useRiderDashboard();
const { groups } = useRiderNav();

const name = computed(() => auth.user?.fullName ?? dash.value?.rider.fullName ?? '');
</script>

<template>
  <aside class="fixed inset-y-0 left-0 z-50 hidden lg:block" aria-label="Main navigation">
    <BmSidebar :groups="groups">
      <template #brand>
        <NuxtLink to="/" aria-label="Home" class="text-[22px] leading-none font-extrabold tracking-[-0.03em] text-white">
          Endesha<span class="text-brand-400">Pay</span><span class="text-brand-400">.</span>
        </NuxtLink>
      </template>
      <template #identity>
        <NuxtLink to="/profile" class="flex items-center gap-2.5 rounded-2xl bg-white/10 px-2.5 py-2 transition hover:bg-white/15">
          <BmAvatar :name="name || 'R'" size="sm" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-small font-bold text-white">{{ name }}</span>
            <span v-if="dash" class="block truncate text-caption text-white/70">{{ dash.organization.name }}</span>
            <span v-else class="mt-1 block h-3 w-24 animate-pulse rounded-full bg-white/15" aria-hidden="true" />
          </span>
        </NuxtLink>
      </template>
      <template #footer>
        <!-- Your bike: the rider's counterpart of the owner's plan card -->
        <div class="flex items-center gap-3 rounded-2xl border border-line bg-canvas px-3 py-2.5 [@media(max-height:620px)]:hidden">
          <span class="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Bike :size="18" aria-hidden="true" /></span>
          <span v-if="dash" class="min-w-0 flex-1">
            <span class="block truncate text-small font-bold text-ink">{{ dash.motorbike?.registrationNumber ?? 'No bike assigned' }}</span>
            <span class="block truncate text-[11px] text-ink-muted">{{ dash.motorbike ? `${dash.motorbike.make} ${dash.motorbike.model}` : 'Ask your owner' }}</span>
          </span>
          <span v-else class="min-w-0 flex-1" aria-hidden="true">
            <span class="block h-3.5 w-20 animate-pulse rounded-full bg-field" />
            <span class="mt-1.5 block h-2.5 w-28 animate-pulse rounded-full bg-field" />
          </span>
        </div>
      </template>
    </BmSidebar>
  </aside>
</template>
