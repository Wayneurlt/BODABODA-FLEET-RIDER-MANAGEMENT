<script setup lang="ts">
/**
 * endeshapay.com: the public landing page. Kept deliberately short and light: one hero with a real
 * rider screen, three steps, six features, one owner screen, a short FAQ. Mobile-first (360px up).
 * Prerendered to plain HTML; the only script is the sign-in menu (a <details>, so it works without it).
 * Images below the hero load lazily and every image has its size set, so nothing jumps while loading.
 */
import {
  ArrowRight,
  BadgeCheck,
  Bike,
  Briefcase,
  ChartColumn,
  Check,
  ChevronDown,
  LogIn,
  Plane,
  ReceiptText,
  Smartphone,
  Users,
  Wallet,
  Wrench,
} from 'lucide-vue-next';

const config = useRuntimeConfig().public;
const ownerUrl = config.ownerUrl as string;
const riderUrl = config.riderUrl as string;
const siteUrl = config.siteUrl as string;
const registerUrl = `${ownerUrl}/register`;
const ownerLogin = `${ownerUrl}/login`;
const riderLogin = `${riderUrl}/login`;
const year = new Date().getFullYear();

const title = 'EndeshaPay: run your bodaboda fleet from your phone';
const description =
  'Riders report M-Pesa payments in ten seconds, you approve them in one tap, and EndeshaPay keeps every balance, bike and report up to date. Built for Kenyan bodaboda owners.';
useHead({
  title,
  link: [
    { rel: 'canonical', href: `${siteUrl}/` },
    { rel: 'preload', as: 'image', href: '/shots/rider-home.webp', type: 'image/webp' },
  ],
  meta: [
    { name: 'description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: `${siteUrl}/` },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: `${siteUrl}/shots/owner-reports.webp` },
    { name: 'twitter:card', content: 'summary_large_image' },
  ],
});

// ── Sign-in menu: closes on an outside click or Escape ──
const signIn = ref<HTMLDetailsElement | null>(null);
function closeSignIn(e: Event) {
  const el = signIn.value;
  if (!el?.open) return;
  if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) el.open = false;
}
onMounted(() => {
  document.addEventListener('click', closeSignIn);
  document.addEventListener('keydown', closeSignIn);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', closeSignIn);
  document.removeEventListener('keydown', closeSignIn);
});

const promises = ['Works on any smartphone', 'Nothing to install', 'Your data stays yours'];

const steps = [
  { icon: Smartphone, who: 'Rider', title: 'Rider taps “I’ve paid”', text: 'After sending M-Pesa, the rider enters the amount and the code. Ten seconds.' },
  { icon: BadgeCheck, who: 'You', title: 'You approve in one tap', text: 'Each payment waits for you with its M-Pesa code. Nothing counts until you approve.' },
  { icon: Wallet, who: 'Done', title: 'Balances update themselves', text: 'Both of you see what is paid, what is owed and any credit. No notebook.' },
];

const features = [
  { icon: Wallet, title: 'Daily targets', text: 'Daily or weekly amounts, rest days and deadlines per rider. Arrears worked out for you.' },
  { icon: ReceiptText, title: 'M-Pesa payments', text: 'Every payment has its transaction code, so checking against your M-Pesa is quick.' },
  { icon: Users, title: 'Riders and bikes', text: 'Profiles, licences, who rides which bike and since when.' },
  { icon: Plane, title: 'Leave and sick-off', text: 'Riders ask from their phone. You decide, and always know who is on the road.' },
  { icon: Wrench, title: 'Service reminders', text: 'Log every service. Get warned before insurance or inspection runs out.' },
  { icon: ChartColumn, title: 'Simple reports', text: 'Collections, balances, expenses and profit per bike, by day, week or month.' },
];

const ownerPoints = ['Today’s collections at a glance', 'Who has paid and who owes', 'Managers with their own login', 'On your phone or laptop'];

const faqs = [
  { q: 'Do my riders need a smartphone?', a: 'Riders with a smartphone use the rider app in their browser and can add it to their home screen. For riders without one, you record their payments yourself.' },
  { q: 'Does it connect to M-Pesa?', a: 'Riders enter the M-Pesa code when they report a payment, and you approve it after checking your messages. EndeshaPay never moves money.' },
  { q: 'Can a manager help me?', a: 'Yes. Add managers with their own login, and remove them or reset their password at any time.' },
  { q: 'Who can see my fleet’s data?', a: 'Only you and the people you add. Every fleet is kept separate, and riders see only their own records.' },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- ── Header ─────────────────────────────────────────── -->
    <header class="sticky top-0 z-40 border-b border-line/70 bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div class="lp-container flex h-15 items-center justify-between gap-3">
        <a href="/" class="shrink-0 text-[21px] font-extrabold leading-none tracking-[-0.035em] text-brand-950 sm:text-[22px]" aria-label="EndeshaPay home">
          Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
        </a>

        <nav class="hidden items-center gap-1 text-small font-semibold text-ink-muted md:flex" aria-label="Sections">
          <a href="#how" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">How it works</a>
          <a href="#features" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">Features</a>
          <a href="#faq" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">Questions</a>
        </nav>

        <div class="flex items-center gap-1">
          <details ref="signIn" class="relative">
            <summary class="inline-flex min-h-10 items-center gap-1.5 rounded-control px-3 text-small font-bold text-ink hover:bg-hover">
              <LogIn class="size-4" aria-hidden="true" />
              Sign in
              <ChevronDown class="size-4 text-ink-faint" aria-hidden="true" />
            </summary>
            <div class="absolute right-0 mt-2 w-64 overflow-hidden rounded-modal border border-line bg-surface p-1.5 shadow-pop">
              <a :href="ownerLogin" class="flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-hover">
                <span class="grid size-9 shrink-0 place-items-center rounded-control bg-brand-100 text-brand-700"><Briefcase class="size-4.5" aria-hidden="true" /></span>
                <span>
                  <span class="block text-small font-bold text-ink">Fleet owner</span>
                  <span class="block text-caption text-ink-muted">Owners and managers</span>
                </span>
              </a>
              <a :href="riderLogin" class="flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-hover">
                <span class="grid size-9 shrink-0 place-items-center rounded-control bg-[#fff1e6] text-[#c2410c]"><Bike class="size-4.5" aria-hidden="true" /></span>
                <span>
                  <span class="block text-small font-bold text-ink">Rider</span>
                  <span class="block text-caption text-ink-muted">Pay, leave and messages</span>
                </span>
              </a>
            </div>
          </details>
          <a :href="registerUrl" class="lp-btn lp-btn-primary hidden min-h-10 px-4 text-small sm:inline-flex">Get started</a>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- ── Hero ───────────────────────────────────────────── -->
      <section class="lp-hero relative overflow-hidden">
        <div class="lp-container relative grid items-center gap-10 pt-10 pb-14 sm:pt-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12 lg:pt-20 lg:pb-20">
          <div class="text-center lg:text-left">
            <h1 class="text-[2.25rem] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[3rem] lg:text-[3.75rem]">
              Know who paid.<br />
              <span class="text-brand-600">Every day.</span>
            </h1>
            <p class="mx-auto mt-5 max-w-xl text-body-lg text-pretty text-ink-muted sm:text-[1.1875rem] sm:leading-8 lg:mx-0">
              Your riders report M-Pesa payments from their phone. You approve them in one tap. EndeshaPay keeps every balance, bike and report up to date.
            </p>
            <div class="mx-auto mt-8 flex max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center lg:justify-start">
              <a :href="registerUrl" class="lp-btn lp-btn-primary min-h-13 px-6">
                Get started
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="riderLogin" class="lp-btn min-h-13 border border-line bg-surface px-6 text-ink shadow-card hover:bg-hover">
                <Bike class="size-4.5 text-[#ea580c]" aria-hidden="true" />
                I’m a rider
              </a>
            </div>
            <ul class="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-small font-semibold text-ink-muted lg:justify-start">
              <li v-for="p in promises" :key="p" class="flex items-center gap-1.5">
                <Check class="size-4 text-brand-600" stroke-width="3" aria-hidden="true" />
                {{ p }}
              </li>
            </ul>
          </div>

          <!-- One real rider screen, with an "approved" card drawn in HTML (no extra image) -->
          <div class="relative mx-auto w-full max-w-[17rem] sm:max-w-[19rem]">
            <div class="pointer-events-none absolute -inset-8 rounded-full bg-brand-400/25 blur-3xl" aria-hidden="true" />
            <div class="relative rounded-[2.4rem] bg-[#11160c] p-[7px] shadow-[0_30px_70px_-20px_rgb(21_30_10/0.55)] ring-1 ring-black/10">
              <img
                src="/shots/rider-home.webp"
                width="780"
                height="1688"
                alt="EndeshaPay rider app: today’s target, confirmed"
                class="block h-auto w-full rounded-[2rem]"
                fetchpriority="high"
                decoding="async"
              />
            </div>
            <div class="absolute -left-8 bottom-28 flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-pop sm:-left-24">
              <span class="grid size-9 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700"><BadgeCheck class="size-5" aria-hidden="true" /></span>
              <span class="text-left">
                <span class="block text-small font-bold text-ink">KES 500 approved</span>
                <span class="block text-caption text-ink-muted">M-Pesa · just now</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- ── How it works ───────────────────────────────────── -->
      <section id="how" class="border-t border-line bg-surface py-16 sm:py-20">
        <div class="lp-container">
          <div class="mx-auto max-w-2xl text-center">
            <p class="lp-eyebrow">How it works</p>
            <h2 class="mt-3 text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-[2.5rem]">Three steps, every day</h2>
          </div>
          <ol class="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
            <li v-for="(s, i) in steps" :key="s.title" class="rounded-card border border-line bg-canvas p-6">
              <div class="flex items-center justify-between">
                <span class="grid size-11 place-items-center rounded-control bg-brand-700 text-white"><component :is="s.icon" class="size-5" aria-hidden="true" /></span>
                <span class="text-caption font-bold uppercase tracking-wider text-ink-faint">Step {{ i + 1 }} · {{ s.who }}</span>
              </div>
              <h3 class="mt-5 text-h2 font-extrabold tracking-tight">{{ s.title }}</h3>
              <p class="mt-2 text-body text-ink-muted">{{ s.text }}</p>
            </li>
          </ol>
        </div>
      </section>

      <!-- ── Features ───────────────────────────────────────── -->
      <section id="features" class="py-16 sm:py-20">
        <div class="lp-container">
          <div class="mx-auto max-w-2xl text-center">
            <p class="lp-eyebrow">Features</p>
            <h2 class="mt-3 text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-[2.5rem]">Everything a boda business needs</h2>
          </div>
          <div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <article v-for="f in features" :key="f.title" class="flex gap-4 rounded-card border border-line bg-surface p-5">
              <span class="grid size-10 shrink-0 place-items-center rounded-control bg-brand-100 text-brand-700"><component :is="f.icon" class="size-5" aria-hidden="true" /></span>
              <span>
                <h3 class="text-h3 font-bold">{{ f.title }}</h3>
                <p class="mt-1 text-small leading-5 text-ink-muted">{{ f.text }}</p>
              </span>
            </article>
          </div>
        </div>
      </section>

      <!-- ── For owners: one real owner screen ──────────────── -->
      <section class="pb-16 sm:pb-20">
        <div class="lp-container">
          <div class="grid items-center gap-10 overflow-hidden rounded-hero bg-brand-950 px-6 pt-10 text-white sm:px-10 lg:grid-cols-2 lg:gap-14 lg:px-14 lg:pt-0">
            <div class="lg:py-14">
              <span class="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-caption font-bold uppercase tracking-wider"><Briefcase class="size-3.5" aria-hidden="true" /> For owners</span>
              <h2 class="mt-4 text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] text-white sm:text-[2.25rem]">Your whole fleet in your pocket</h2>
              <ul class="mt-6 grid gap-3">
                <li v-for="p in ownerPoints" :key="p" class="flex items-center gap-3 text-body font-semibold text-white/90">
                  <span class="grid size-6 shrink-0 place-items-center rounded-full bg-lime text-brand-950"><Check class="size-3.5" stroke-width="3" aria-hidden="true" /></span>
                  {{ p }}
                </li>
              </ul>
              <a :href="registerUrl" class="lp-btn lp-btn-lime mt-8 w-full sm:w-auto">Create your account <ArrowRight class="size-4.5" aria-hidden="true" /></a>
            </div>
            <div class="mx-auto w-full max-w-[16rem] self-end lg:mt-14">
              <div class="h-80 overflow-hidden rounded-t-[2.2rem] bg-[#0b0f07] p-[7px] pb-0 sm:h-96">
                <img
                  src="/shots/owner-payments.webp"
                  width="780"
                  height="1688"
                  alt="EndeshaPay owner app: payments waiting for approval"
                  loading="lazy"
                  decoding="async"
                  class="block h-auto w-full rounded-t-[1.8rem]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── Questions ──────────────────────────────────────── -->
      <section id="faq" class="border-t border-line bg-surface py-16 sm:py-20">
        <div class="lp-container max-w-3xl">
          <h2 class="text-center text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-[2.5rem]">Questions</h2>
          <div class="mt-8 divide-y divide-line border-y border-line">
            <details v-for="f in faqs" :key="f.q" class="group py-1">
              <summary class="flex min-h-14 items-center justify-between gap-4 py-3 text-body-lg font-bold text-ink">
                {{ f.q }}
                <span class="grid size-8 shrink-0 place-items-center rounded-full bg-field text-ink-muted transition-transform group-open:rotate-45">
                  <svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
                </span>
              </summary>
              <p class="pr-12 pb-4 text-body text-ink-muted">{{ f.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- ── Closing call to action ─────────────────────────── -->
      <section class="py-16 sm:py-20">
        <div class="lp-container text-center">
          <h2 class="mx-auto max-w-xl text-[1.75rem] font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-[2.5rem]">Set up your fleet this afternoon</h2>
          <p class="mx-auto mt-3 max-w-md text-body-lg text-ink-muted">Add your bikes and riders, and they can start reporting payments today.</p>
          <div class="mx-auto mt-8 flex max-w-sm flex-col justify-center gap-3 sm:max-w-none sm:flex-row">
            <a :href="registerUrl" class="lp-btn lp-btn-primary min-h-13 px-6">Get started <ArrowRight class="size-4.5" aria-hidden="true" /></a>
            <a :href="ownerLogin" class="lp-btn min-h-13 border border-line bg-surface px-6 text-ink hover:bg-hover">I already have an account</a>
          </div>
        </div>
      </section>
    </main>

    <!-- ── Footer ─────────────────────────────────────────── -->
    <footer class="border-t border-line bg-surface pt-10 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div class="lp-container flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p class="text-[20px] font-extrabold leading-none tracking-[-0.035em] text-brand-950">
            Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
          </p>
          <p class="mt-3 max-w-xs text-small text-ink-muted">Fleet and rider management for Kenyan bodaboda businesses.</p>
        </div>
        <nav aria-label="Accounts" class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold text-ink-muted">
          <a :href="registerUrl" class="inline-flex min-h-8 items-center hover:text-ink">Create account</a>
          <a :href="ownerLogin" class="inline-flex min-h-8 items-center hover:text-ink">Owner sign in</a>
          <a :href="riderLogin" class="inline-flex min-h-8 items-center hover:text-ink">Rider sign in</a>
        </nav>
      </div>
      <div class="lp-container mt-8">
        <p class="border-t border-line pt-6 text-caption text-ink-faint">© {{ year }} EndeshaPay</p>
      </div>
    </footer>
  </div>
</template>
