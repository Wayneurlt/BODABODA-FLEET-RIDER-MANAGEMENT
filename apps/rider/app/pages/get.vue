<script setup lang="ts">
import { Check, Download, EllipsisVertical, LogIn, Share, SquarePlus } from 'lucide-vue-next';

/**
 * The page a boss's "get the app" link opens (rider.endeshapay.com/get?phone=…).
 * Walks the rider through putting the app on their Home Screen, then on to sign in.
 */
definePageMeta({ layout: 'auth', public: true });
useHead({ title: 'Get the app · EndeshaPay Rider' });

const route = useRoute();
const auth = useAuthStore();
const { isIOS, isStandalone, canInstall, install } = usePush();

const phone = typeof route.query.phone === 'string' ? route.query.phone.replace(/[^\d+]/g, '').slice(0, 16) : '';
const justInstalled = ref(false);
const installing = ref(false);

// Remembered so the sign-in screen can fill it in, also inside the installed app on Android.
onMounted(() => {
  if (phone) {
    try {
      localStorage.setItem('bm.rider.phone', phone);
    } catch {}
  }
  // Already opened from the Home Screen: nothing to install.
  if (isStandalone.value) void navigateTo(loginTo.value);
});

const isAndroid = computed(() => import.meta.client && /Android/i.test(navigator.userAgent));
// Chat apps and social apps open links in their own browser, where installing is not possible.
const inAppBrowser = computed(() => import.meta.client && /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|; wv\)/i.test(navigator.userAgent));
const iosNotSafari = computed(() => isIOS.value && import.meta.client && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(navigator.userAgent));

async function installNow() {
  installing.value = true;
  try {
    justInstalled.value = await install();
  } finally {
    installing.value = false;
  }
}

const loginTo = computed(() => (auth.isAuthenticated ? '/' : phone ? `/login?phone=${encodeURIComponent(phone)}` : '/login'));
</script>

<template>
  <BmAuthLayout tone="rider" compact tagline="Your daily target, simple and clear.">
    <div class="flex flex-1 flex-col gap-5">
      <div>
        <h1 class="text-h1 font-extrabold tracking-tight">Get the app on your phone</h1>
        <p class="mt-1 text-body-lg text-ink-muted">Your boss has made you an account. Put the app on your Home Screen, then sign in.</p>
      </div>

      <!-- Wrong browser: nothing below will work until the page is opened in the phone's own browser. -->
      <p v-if="inAppBrowser || iosNotSafari" role="alert" class="rounded-card bg-warning-bg px-4 py-3 text-body font-medium text-warning">
        Open this link in <strong>{{ isIOS ? 'Safari' : 'Chrome' }}</strong> to install the app. Tap the menu, then "Open in {{ isIOS ? 'Safari' : 'browser' }}".
      </p>

      <!-- Step 1 -->
      <section class="rounded-card border border-line bg-surface p-4">
        <p class="bm-eyebrow">Step 1</p>

        <template v-if="justInstalled">
          <p class="mt-1 flex items-center gap-2 text-body-lg font-bold"><Check class="size-5 text-success" aria-hidden="true" /> Done. The app is on your phone.</p>
          <p class="mt-1 text-body text-ink-muted">Look for <strong>EndeshaPay</strong> on your Home Screen and open it.</p>
        </template>

        <template v-else-if="canInstall">
          <p class="mt-1 text-body-lg font-bold">Install the app</p>
          <p class="mt-1 text-body text-ink-muted">It is free and small. It works like any other app.</p>
          <BmButton variant="primary" size="lg" block class="mt-4" :icon="Download" :loading="installing" @click="installNow">Install app</BmButton>
        </template>

        <template v-else-if="isIOS">
          <p class="mt-1 text-body-lg font-bold">Add it to your Home Screen</p>
          <ol class="mt-3 flex flex-col gap-3 text-body">
            <li class="flex items-start gap-3">
              <span class="bm-get-step">1</span>
              <span>In Safari, tap the <strong>Share</strong> button <Share class="inline size-4 align-[-2px]" aria-label="Share" /> at the bottom of the screen.</span>
            </li>
            <li class="flex items-start gap-3">
              <span class="bm-get-step">2</span>
              <span>Scroll down and tap <strong>Add to Home Screen</strong> <SquarePlus class="inline size-4 align-[-2px]" aria-hidden="true" />.</span>
            </li>
            <li class="flex items-start gap-3">
              <span class="bm-get-step">3</span>
              <span>Tap <strong>Add</strong>. Then open <strong>EndeshaPay</strong> from your Home Screen.</span>
            </li>
          </ol>
        </template>

        <template v-else>
          <p class="mt-1 text-body-lg font-bold">Add it to your Home Screen</p>
          <ol class="mt-3 flex flex-col gap-3 text-body">
            <li class="flex items-start gap-3">
              <span class="bm-get-step">1</span>
              <span>In Chrome, tap the menu <EllipsisVertical class="inline size-4 align-[-2px]" aria-label="menu" /> at the top right.</span>
            </li>
            <li class="flex items-start gap-3">
              <span class="bm-get-step">2</span>
              <span>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</span>
            </li>
            <li class="flex items-start gap-3">
              <span class="bm-get-step">3</span>
              <span>Tap <strong>Install</strong>. Then open <strong>EndeshaPay</strong> from your Home Screen.</span>
            </li>
          </ol>
          <p v-if="!isAndroid" class="mt-3 text-small text-ink-muted">On a computer? Open this link on your phone instead.</p>
        </template>
      </section>

      <!-- Step 2 -->
      <section class="rounded-card border border-line bg-surface p-4">
        <p class="bm-eyebrow">Step 2</p>
        <p class="mt-1 text-body-lg font-bold">Sign in</p>
        <p class="mt-1 text-body text-ink-muted">
          Use your phone number<template v-if="phone"> (<strong class="text-ink">{{ phone }}</strong>)</template> and the password your boss gave you. You will then choose your own password.
        </p>
        <BmButton :to="loginTo" variant="secondary" size="lg" block class="mt-4" :icon="LogIn">Sign in now</BmButton>
      </section>

      <p class="mt-auto text-center text-small text-ink-muted">No password? Ask your boss to send it again.</p>
    </div>
  </BmAuthLayout>
</template>

<style scoped>
.bm-get-step {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 9999px;
  background: var(--color-brand-50, #eef);
  color: var(--color-brand-800, #223);
  font-weight: 800;
  font-size: 0.875rem;
}
</style>
