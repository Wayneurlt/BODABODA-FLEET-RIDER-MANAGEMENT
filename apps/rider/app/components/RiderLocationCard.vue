<script setup lang="ts">
import { MapPin, MapPinOff } from 'lucide-vue-next';

/**
 * Location sharing switch. Shown only when the fleet turned tracking on. `compact` (home screen)
 * shows the card only while the rider still has to act: agree, or unblock location.
 */
const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false });
const sharing = useLocationSharing();
const toast = useToast();
const busy = ref(false);

const state = computed(() => sharing.state.value);
const status = computed(() => sharing.status.value);
const visible = computed(() => !!state.value?.enabled && (!props.compact || !state.value.consent || status.value === 'blocked' || status.value === 'unsupported'));

async function toggle(on: boolean) {
  busy.value = true;
  try {
    await sharing.setConsent(on);
    toast.success(on ? 'Location sharing is on' : 'Location sharing is off');
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not change location sharing');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section v-if="visible" class="rounded-card border border-line bg-surface p-5" aria-labelledby="loc-title">
    <div class="flex items-start gap-3">
      <span
        class="grid size-10 shrink-0 place-items-center rounded-full"
        :class="state?.consent && status === 'on' ? 'bg-success-bg text-success' : 'bg-[#fff1e6] text-[#c2410c]'"
      >
        <component :is="state?.consent ? MapPin : MapPinOff" class="size-5" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 id="loc-title" class="text-body-lg font-bold">
          <template v-if="!state?.consent">Share your location while you work</template>
          <template v-else-if="status === 'blocked'">Location is blocked on this phone</template>
          <template v-else-if="status === 'unsupported'">This phone can't share location</template>
          <template v-else>Sharing your location</template>
        </h2>
        <p class="mt-1 text-body text-ink-muted">
          <template v-if="!state?.consent">Your boss has turned on bike tracking. While EndeshaPay is open on your phone, they can see where your bike is. You can turn it off at any time.</template>
          <template v-else-if="status === 'blocked'">Allow location for this site in your browser settings, then open EndeshaPay again.</template>
          <template v-else-if="status === 'unsupported'">Try another browser, such as Chrome.</template>
          <template v-else>Your boss can see where your bike is while EndeshaPay is open. Sharing pauses when the app is closed.</template>
        </p>
        <div class="mt-4 flex flex-wrap gap-2">
          <BmButton v-if="!state?.consent" size="lg" :loading="busy" @click="toggle(true)">Turn on</BmButton>
          <BmButton v-else variant="secondary" :loading="busy" @click="toggle(false)">Turn off</BmButton>
        </div>
      </div>
    </div>
  </section>
</template>
