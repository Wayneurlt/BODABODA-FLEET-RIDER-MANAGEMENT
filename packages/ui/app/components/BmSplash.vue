<script setup lang="ts">
/**
 * Opening splash: the BodaManager rider drives across the screen trailing exhaust smoke.
 *
 * Robustness rules:
 * - Shown on EVERY full page load (including a hard refresh) of a sign-in page (/login,
 *   /register). Anywhere else (signed-in pages) only once per browser session, so refreshing
 *   while working doesn't replay it. Decided synchronously during setup so it is in the very
 *   first frame the app paints (it takes over seamlessly from the static spa-loading-template,
 *   which uses the same background and the same rule).
 * - Never blocks the app: everything underneath loads normally, and the splash always removes
 *   itself (normal end ≈4.6s, hard cap 7s) even if an animation event never fires.
 * - Any tap, click or key press skips it.
 * - prefers-reduced-motion: no movement; a still frame that fades out after ~1.6s.
 * - Fixed brand-green palette in every app (the rider app's navy/orange applies only after
 *   sign-in), so the "same motorbike" greets all three apps.
 */
const KEY = 'bm.splash.seen';
/** Keep in sync with the regex in spa-loading-template.html. */
const SIGN_IN_PATH = /^\/(login|register)\/?$/;
const kind = useRuntimeConfig().public.appKind as string;
const product = kind === 'rider' ? 'Rider' : kind === 'admin' ? 'Console' : 'Manager';
const tagline =
  kind === 'rider' ? 'Your payments, your bike, your time off.' : kind === 'admin' ? 'The platform, at a glance.' : 'Your fleet, every shilling accounted for.';

function shouldShow(): boolean {
  if (!import.meta.client) return false;
  if (SIGN_IN_PATH.test(window.location.pathname)) return true;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
  } catch {
    // Storage blocked (private mode policies): still show it, just not remembered.
  }
  return true;
}

const visible = ref(shouldShow());
const leaving = ref(false);
const reduced = import.meta.client && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const timers: ReturnType<typeof setTimeout>[] = [];

function finish() {
  if (!visible.value || leaving.value) return;
  leaving.value = true;
  timers.push(setTimeout(() => (visible.value = false), 380));
}
function onKey() {
  finish();
}

// The page underneath keeps loading but must not scroll (or show a scrollbar) behind the splash.
let prevOverflow = '';
function lockScroll(on: boolean) {
  const el = document.documentElement;
  if (on) {
    prevOverflow = el.style.overflow;
    el.style.overflow = 'hidden';
  } else {
    el.style.overflow = prevOverflow;
  }
}

onMounted(() => {
  if (!visible.value) return;
  lockScroll(true);
  // Ride ends at ≈3.75s; the wordmark then holds briefly before the fade.
  timers.push(setTimeout(finish, reduced ? 1600 : 4250));
  timers.push(setTimeout(() => (visible.value = false), 7000)); // fail-safe
  window.addEventListener('keydown', onKey, { once: true });
});
watch(visible, (v) => {
  if (v) return;
  window.removeEventListener('keydown', onKey);
  lockScroll(false);
});
onBeforeUnmount(() => {
  if (visible.value) lockScroll(false);
  timers.forEach(clearTimeout);
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <div
    v-if="visible"
    class="bm-splash"
    :class="{ 'is-leaving': leaving, 'is-reduced': reduced }"
    role="status"
    aria-live="polite"
    @pointerdown="finish"
  >
    <span class="sr-only">Opening Boda{{ product }}</span>

    <div class="bm-splash-scene" aria-hidden="true">
      <span class="bm-splash-orb bm-splash-orb--a" />
      <span class="bm-splash-orb bm-splash-orb--b" />

      <div class="bm-splash-brand">
        <p class="bm-splash-word">Boda<span>{{ product }}</span><span>.</span></p>
        <p class="bm-splash-tag">{{ tagline }}</p>
      </div>

      <div class="bm-splash-road"><span class="bm-splash-lane" /></div>

      <div class="bm-splash-bike">
        <span class="bm-splash-glow" />
        <span class="bm-splash-shadow" />
        <span v-for="i in 8" :key="i" class="bm-splash-puff" :style="{ '--i': i }" />
        <div class="bm-splash-bump">
          <BmRiderIllustration bare />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bm-splash {
  position: fixed;
  inset: 0;
  z-index: 300;
  overflow: hidden;
  cursor: pointer;
  color: #fff;
  /* Fixed brand greens (see the component comment); matches spa-loading-template.html. */
  background:
    radial-gradient(120% 90% at 85% 0%, rgb(141 198 63 / 0.35) 0%, transparent 55%),
    linear-gradient(160deg, #1a2709 0%, #2f4712 45%, #4d7a1f 100%);
  transition:
    opacity 360ms ease,
    transform 360ms ease;
}
.bm-splash.is-leaving {
  opacity: 0;
  transform: scale(1.02);
}

.bm-splash-scene {
  position: absolute;
  inset: 0;
}

/* Soft decorative circles, as on the sign-in hero */
.bm-splash-orb {
  position: absolute;
  border-radius: 9999px;
  background: rgb(255 255 255 / 0.06);
}
.bm-splash-orb--a {
  width: 60vmax;
  height: 60vmax;
  top: -30vmax;
  right: -18vmax;
}
.bm-splash-orb--b {
  width: 40vmax;
  height: 40vmax;
  bottom: -22vmax;
  left: -14vmax;
  background: rgb(255 255 255 / 0.04);
}

/* Wordmark */
.bm-splash-brand {
  position: absolute;
  left: 0;
  right: 0;
  top: 30%;
  text-align: center;
  padding: 0 24px;
  animation: bm-splash-rise 600ms cubic-bezier(0.2, 0.8, 0.2, 1) 120ms both;
}
.bm-splash-word {
  font-size: clamp(2.4rem, 8vw, 4.25rem);
  font-weight: 800;
  letter-spacing: -0.035em;
  line-height: 1;
}
.bm-splash-word span {
  color: #8dc63f;
}
.bm-splash-tag {
  margin-top: 12px;
  font-size: clamp(0.95rem, 2.6vw, 1.15rem);
  color: rgb(255 255 255 / 0.78);
}

/* Road with moving lane markings */
.bm-splash-road {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 14%;
  height: 10px;
  background: rgb(0 0 0 / 0.18);
  border-radius: 9999px;
  overflow: hidden;
}
.bm-splash-lane {
  position: absolute;
  inset: 3px -80px;
  background: repeating-linear-gradient(90deg, rgb(255 255 255 / 0.35) 0 28px, transparent 28px 64px);
  animation: bm-splash-lane 420ms linear infinite;
}

/* The bike drives in from the left, eases through the middle, then speeds off right */
.bm-splash-bike {
  position: absolute;
  left: 0;
  bottom: calc(14% - 2px);
  width: clamp(230px, 60vw, 400px);
  aspect-ratio: 360 / 280;
  will-change: transform;
  animation: bm-splash-ride 3400ms cubic-bezier(0.45, 0.05, 0.4, 1) 350ms both;
}
/* A soft spotlight and a ground shadow keep the green bike readable on the green backdrop */
.bm-splash-glow {
  position: absolute;
  inset: -18% -12% 4% -12%;
  border-radius: 9999px;
  background: radial-gradient(closest-side, rgb(213 236 178 / 0.32), rgb(213 236 178 / 0.1) 60%, transparent);
}
.bm-splash-shadow {
  position: absolute;
  left: 18%;
  right: 12%;
  bottom: 2%;
  height: 6%;
  border-radius: 9999px;
  background: rgb(0 0 0 / 0.28);
  filter: blur(4px);
}
.bm-splash-bump {
  position: relative;
  width: 100%;
  height: 100%;
  animation: bm-splash-bump 260ms ease-in-out infinite;
}
.bm-splash-bump :deep(svg) {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.bm-splash-bump :deep(.bm-wheel) {
  animation: bm-splash-spin 300ms linear infinite;
}

/* Exhaust smoke: puffs leave the exhaust tip (≈19% / 71% of the drawing) and drift back */
.bm-splash-puff {
  position: absolute;
  left: 17%;
  top: 68%;
  width: 9%;
  aspect-ratio: 1;
  border-radius: 9999px;
  background: radial-gradient(circle at 40% 40%, rgb(255 255 255 / 0.85), rgb(226 232 214 / 0.55) 60%, transparent 72%);
  opacity: 0;
  animation: bm-splash-puff 900ms ease-out infinite;
  animation-delay: calc(var(--i) * 110ms);
}
.bm-splash-puff:nth-child(odd) {
  --rise: -34%;
}
.bm-splash-puff:nth-child(even) {
  --rise: -10%;
}

/* Reduced motion: a calm still frame */
.is-reduced .bm-splash-bike {
  animation: none;
  transform: translateX(calc(50vw - 50%));
}
.is-reduced .bm-splash-brand,
.is-reduced .bm-splash-lane,
.is-reduced .bm-splash-bump,
.is-reduced .bm-splash-bump :deep(.bm-wheel) {
  animation: none;
}
.is-reduced .bm-splash-puff {
  display: none;
}

@keyframes bm-splash-ride {
  0% {
    transform: translateX(-110%);
  }
  42% {
    transform: translateX(calc(50vw - 55%));
  }
  58% {
    transform: translateX(calc(50vw - 45%));
  }
  100% {
    transform: translateX(calc(100vw + 15%));
  }
}
@keyframes bm-splash-bump {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-1.2%);
  }
}
@keyframes bm-splash-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes bm-splash-lane {
  to {
    transform: translateX(-64px);
  }
}
@keyframes bm-splash-puff {
  0% {
    opacity: 0.8;
    transform: translate(0, 0) scale(0.35);
  }
  100% {
    opacity: 0;
    transform: translate(-260%, var(--rise)) scale(2.1);
  }
}
@keyframes bm-splash-rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
