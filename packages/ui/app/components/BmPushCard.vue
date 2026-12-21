<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { BellOff, BellRing, Download, Share, SquarePlus } from 'lucide-vue-next';

/**
 * "Get alerts on this phone": turns Web Push on/off for this browser and offers to install
 * the app. Hidden when the server has push switched off or the browser can't do it.
 */
const props = withDefaults(defineProps<{ who?: string }>(), { who: 'payments, requests and announcements' });

const push = usePush();
const toast = useToast();
const s = push.state;

onMounted(() => void push.refresh());

const mode = computed<'hidden' | 'ios' | 'denied' | 'on' | 'off'>(() => {
  if (!s.ready) return 'hidden';
  if (push.needsInstallFirst.value) return 'ios';
  if (!push.supported.value || !s.serverEnabled) return 'hidden';
  if (s.permission === 'denied') return 'denied';
  return s.subscribed ? 'on' : 'off';
});

async function turnOn() {
  try {
    const ok = await push.enable();
    if (ok) toast.success('Notifications are on', 'You will get alerts on this phone, even when the app is closed.');
    else if (s.permission === 'denied') toast.error('Notifications are blocked', 'Allow them for this site in your browser settings.');
  } catch (e) {
    toast.error('Could not turn on notifications', (e as Error).message);
  }
}
async function test() {
  try {
    const n = await push.sendTest();
    if (n) toast.info('Test sent', 'It should appear in a few seconds.');
    else toast.error('Nothing was sent', 'Turn notifications off and on again.');
  } catch (e) {
    toast.error('Could not send a test', (e as Error).message);
  }
}
async function install() {
  if (await push.install()) toast.success('App installed', 'Open EndeshaPay from your home screen.');
}
</script>

<template>
  <div v-if="mode !== 'hidden'" class="rounded-card border border-line bg-surface p-4 shadow-card">
    <!-- iPhone in Safari: push needs the Home Screen app first -->
    <template v-if="mode === 'ios'">
      <div class="flex gap-3">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><BellRing class="size-5" aria-hidden="true" /></span>
        <div class="min-w-0">
          <p class="font-bold text-ink">Get alerts on your iPhone</p>
          <p class="text-small text-ink-muted">Add EndeshaPay to your Home Screen first, then open it from there and turn notifications on.</p>
        </div>
      </div>
      <ol class="mt-3 flex flex-col gap-2 text-small text-ink">
        <li class="flex items-center gap-2"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-field font-bold">1</span> Tap <Share class="size-4 text-info" aria-label="Share" /> at the bottom of Safari</li>
        <li class="flex items-center gap-2"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-field font-bold">2</span> Choose <SquarePlus class="size-4" aria-hidden="true" /> <b>Add to Home Screen</b></li>
        <li class="flex items-center gap-2"><span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-field font-bold">3</span> Open EndeshaPay from your Home Screen</li>
      </ol>
    </template>

    <div v-else class="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div class="flex min-w-0 flex-1 gap-3">
        <span :class="['flex size-10 shrink-0 items-center justify-center rounded-full', mode === 'on' ? 'bg-success-bg text-success' : mode === 'denied' ? 'bg-field text-ink-muted' : 'bg-brand-50 text-brand-700']">
          <BellOff v-if="mode === 'denied'" class="size-5" aria-hidden="true" />
          <BellRing v-else class="size-5" aria-hidden="true" />
        </span>
        <div class="min-w-0">
          <p class="font-bold text-ink">{{ mode === 'on' ? 'Phone alerts are on' : mode === 'denied' ? 'Notifications are blocked' : 'Get alerts on this phone' }}</p>
          <p class="text-small text-ink-muted">
            <template v-if="mode === 'on'">You'll get {{ props.who }} here, even when the app is closed.</template>
            <template v-else-if="mode === 'denied'">Allow notifications for this site in your browser settings, then come back.</template>
            <template v-else>Know straight away about {{ props.who }}.</template>
          </p>
        </div>
      </div>
      <div class="flex shrink-0 flex-wrap gap-2">
        <template v-if="mode === 'off'">
          <BmButton size="sm" :loading="s.busy" @click="turnOn">Turn on</BmButton>
          <BmButton v-if="push.canInstall.value" size="sm" variant="secondary" :icon="Download" @click="install">Install app</BmButton>
        </template>
        <template v-else-if="mode === 'on'">
          <BmButton size="sm" variant="secondary" @click="test">Send a test</BmButton>
          <BmButton size="sm" variant="ghost" :loading="s.busy" @click="push.disable()">Turn off</BmButton>
        </template>
        <BmButton v-else-if="push.canInstall.value" size="sm" variant="secondary" :icon="Download" @click="install">Install app</BmButton>
      </div>
    </div>
  </div>
</template>
