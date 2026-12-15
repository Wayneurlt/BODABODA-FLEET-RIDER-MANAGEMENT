<script setup lang="ts">
/**
 * endeshapay.com: the public landing page. Product-led: the hero and the "money loop" show real
 * screens of the owner and rider apps (public/shots, captured from the demo fleet).
 * Mobile-first (360px up). Prerendered, so everything must render without the browser; the only
 * client-side behaviour is the sign-in menu.
 */
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Bike,
  Briefcase,
  CalendarCheck,
  ChartColumn,
  Check,
  ChevronDown,
  FileSpreadsheet,
  LogIn,
  Plane,
  ReceiptText,
  ShieldCheck,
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

const title = 'EndeshaPay: bodaboda fleet management, every shilling accounted for';
const description =
  'Track daily remittances, approve M-Pesa payments and manage riders, motorbikes, leave and maintenance in one place. Built for Kenyan bodaboda owners.';
useHead({
  title,
  link: [
    { rel: 'canonical', href: `${siteUrl}/` },
    { rel: 'preload', as: 'image', href: '/shots/owner-reports.webp', type: 'image/webp' },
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

// ── Sign-in menu (a <details>, so it also works before the script loads) ──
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

const proof = [
  { icon: ReceiptText, title: 'M-Pesa code on every payment', text: 'No more scrolling through messages' },
  { icon: BadgeCheck, title: 'Nothing counts until you approve', text: 'Your books match your M-Pesa' },
  { icon: Smartphone, title: 'Works on any smartphone', text: 'No app store, no installs' },
  { icon: FileSpreadsheet, title: 'Export to CSV any time', text: 'Your data stays yours' },
];

const loop = [
  {
    n: '01',
    who: 'Rider',
    title: 'The rider taps “I’ve paid”',
    text: 'After sending money on M-Pesa, the rider enters the amount and the transaction code. It takes ten seconds.',
    img: '/shots/rider-pay.webp',
    alt: 'Rider app: the “I’ve paid” screen asking how much was sent',
  },
  {
    n: '02',
    who: 'You',
    title: 'You check it and approve',
    text: 'Payments wait for you with the code beside them. Approve or reject in one tap, from wherever you are.',
    img: '/shots/owner-payments.webp',
    alt: 'Owner app: payments awaiting confirmation, approved and rejected',
  },
  {
    n: '03',
    who: 'Both',
    title: 'Balances settle themselves',
    text: 'The rider sees the target confirmed. You see who is up to date, who owes, and how much came in.',
    img: '/shots/rider-home.webp',
    alt: 'Rider app: today’s target confirmed, with the rider’s credit balance',
  },
];

const features = [
  { icon: Wallet, title: 'Remittance targets', text: 'Daily or weekly amounts, rest days and deadlines per rider. Arrears and credit are worked out for you.' },
  { icon: Users, title: 'Riders and attendance', text: 'Profiles, licences and next of kin, with an attendance calendar for every rider.' },
  { icon: Bike, title: 'Motorbikes and assignments', text: 'Every bike, who rides it and since when. Swap riders without losing history.' },
  { icon: Wrench, title: 'Maintenance and reminders', text: 'Log every service. Get warned before insurance or inspection runs out.' },
  { icon: Plane, title: 'Leave and sick-off', text: 'Riders apply from their phone. You approve, and always know who is on the road.' },
  { icon: ChartColumn, title: 'Expenses and reports', text: 'Collections, outstanding balances, expenses and profit per motorbike, by period.' },
  { icon: Bell, title: 'Announcements', text: 'Send a message to all your riders at once. It lands in their app.' },
  { icon: ShieldCheck, title: 'Managers and privacy', text: 'Add managers with their own login. Riders only ever see their own records.' },
];

const ownerPoints = ['See today’s collections at a glance', 'Approve payments in one tap', 'Reports by day, week or month', 'Works on phone and laptop'];
const riderPoints = [
  { icon: Wallet, text: 'Today’s target and balance' },
  { icon: ReceiptText, text: '“I’ve paid” with the M-Pesa code' },
  { icon: CalendarCheck, text: 'Leave and sick-off requests' },
  { icon: Bell, text: 'Announcements from the owner' },
];

const faqs = [
  { q: 'Do my riders need a smartphone?', a: 'Riders with a smartphone use the rider app in their browser and can add it to their home screen. For riders without one, you record their payments yourself.' },
  { q: 'Does it connect to M-Pesa?', a: 'Riders enter the M-Pesa transaction code when they report a payment. You compare it with your M-Pesa messages and approve it. EndeshaPay never moves money.' },
  { q: 'Can a manager help me run it?', a: 'Yes. Add managers with their own login, and remove them or reset their password at any time.' },
  { q: 'Who can see my fleet’s data?', a: 'Only you and the people you add. Every fleet’s data is kept separate, and riders see only their own records.' },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- ── Header ─────────────────────────────────────────── -->
    <header class="sticky top-0 z-40 border-b border-line/80 bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div class="lp-container flex h-16 items-center justify-between gap-3">
        <a href="/" class="shrink-0 text-[21px] font-extrabold leading-none tracking-[-0.035em] text-brand-950 sm:text-[23px]" aria-label="EndeshaPay home">
          Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
        </a>

        <nav class="hidden items-center gap-1 text-small font-semibold text-ink-muted md:flex" aria-label="Sections">
          <a href="#how" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">How it works</a>
          <a href="#features" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">Features</a>
          <a href="#faq" class="rounded-control px-3 py-2 hover:bg-hover hover:text-ink">FAQ</a>
        </nav>

        <div class="flex items-center gap-1.5">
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
                  <span class="block text-caption text-ink-muted">Pay, leave and announcements</span>
                </span>
              </a>
            </div>
          </details>
          <a :href="registerUrl" class="lp-btn lp-btn-primary hidden min-h-10 px-4 text-small sm:inline-flex">Get started</a>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- ── Hero: headline + the real product ──────────────── -->
      <section class="lp-hero relative overflow-hidden">
        <div class="lp-container relative pt-10 sm:pt-16 lg:pt-20">
          <div class="mx-auto max-w-3xl text-center">
            <h1 class="text-[2.375rem] font-extrabold leading-[1.04] tracking-[-0.035em] sm:text-[3.25rem] lg:text-[4.25rem]">
              Every shilling your riders owe,
              <span class="bg-gradient-to-r from-brand-700 to-brand-500 bg-clip-text text-transparent">accounted for.</span>
            </h1>
            <p class="mx-auto mt-5 max-w-xl text-body-lg text-pretty text-ink-muted sm:text-[1.1875rem] sm:leading-8">
              Riders report M-Pesa payments from their phone. You approve them. EndeshaPay keeps the balances, the bikes and the reports, so you don’t have to.
            </p>
            <div class="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
              <a :href="registerUrl" class="lp-btn lp-btn-primary min-h-13 w-full px-6 sm:w-auto">
                Get started
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="riderLogin" class="lp-btn min-h-13 w-full border border-line bg-surface px-6 text-ink shadow-card hover:bg-hover sm:w-auto">
                <Bike class="size-4.5 text-[#ea580c]" aria-hidden="true" />
                I’m a rider
              </a>
            </div>
          </div>

          <!-- Product composition: owner reports on a laptop, rider app on a phone -->
          <div class="relative mx-auto mt-12 max-w-5xl pb-14 sm:mt-16 sm:pb-20">
            <div class="pointer-events-none absolute inset-x-[10%] top-[8%] bottom-[10%] rounded-full bg-brand-400/25 blur-3xl" aria-hidden="true" />
            <div class="relative mr-[12%] sm:mr-[9%]">
              <div class="rounded-t-[14px] bg-[#11160c] p-[5px] shadow-[0_30px_80px_-20px_rgb(21_30_10/0.45)] ring-1 ring-black/10 sm:rounded-t-[20px] sm:p-[9px]">
                <img
                  src="/shots/owner-reports.webp"
                  width="2560"
                  height="1600"
                  alt="EndeshaPay owner app on a laptop: collections report, expected versus approved money per day"
                  class="block h-auto w-full rounded-t-[9px] sm:rounded-t-[12px]"
                  fetchpriority="high"
                  decoding="async"
                />
              </div>
              <div class="relative -mx-[5%] h-2.5 rounded-b-[10px] bg-gradient-to-b from-[#d9ded2] to-[#aab2a0] sm:h-4 sm:rounded-b-[16px]">
                <div class="absolute top-0 left-1/2 h-1 w-[16%] -translate-x-1/2 rounded-b-md bg-[#9aa290] sm:h-1.5" />
              </div>
            </div>
            <div class="absolute right-0 bottom-6 w-[33%] sm:bottom-8 sm:w-[24%] lg:w-[22%]">
              <div class="rounded-[1.4rem] bg-[#11160c] p-[4px] shadow-[0_24px_60px_-12px_rgb(21_30_10/0.5)] ring-1 ring-black/10 sm:rounded-[2.4rem] sm:p-[7px]">
                <img
                  src="/shots/rider-home.webp"
                  width="780"
                  height="1688"
                  alt="EndeshaPay rider app on a phone: today’s target confirmed"
                  class="block h-auto w-full rounded-[1.15rem] sm:rounded-[2rem]"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── Proof strip ────────────────────────────────────── -->
      <section class="bg-brand-950 text-white" aria-label="Why owners trust it">
        <div class="lp-container grid grid-cols-1 divide-y divide-white/10 min-[480px]:grid-cols-2 min-[480px]:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div v-for="p in proof" :key="p.title" class="flex items-start gap-3 py-5 min-[480px]:py-6 lg:px-6 lg:first:pl-0">
            <span class="grid size-10 shrink-0 place-items-center rounded-control bg-white/8 text-lime ring-1 ring-white/10">
              <component :is="p.icon" class="size-5" aria-hidden="true" />
            </span>
            <span>
              <span class="block text-small font-bold leading-5 text-white">{{ p.title }}</span>
              <span class="mt-0.5 block text-caption text-white/60">{{ p.text }}</span>
            </span>
          </div>
        </div>
      </section>

      <!-- ── The money loop ─────────────────────────────────── -->
      <section id="how" class="py-16 sm:py-24">
        <div class="lp-container">
          <div class="max-w-2xl">
            <p class="lp-eyebrow">How the money moves</p>
            <h2 class="mt-3 text-[1.875rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[2.75rem]">From M-Pesa to your books in three taps</h2>
            <p class="mt-4 text-body-lg text-ink-muted">The same loop every day, for every rider. No notebook, no guessing who paid.</p>
          </div>

          <ol class="mt-10 grid gap-5 md:grid-cols-3 md:gap-6">
            <li v-for="s in loop" :key="s.n" class="lp-card flex flex-col overflow-hidden">
              <div class="p-5 sm:p-6">
                <div class="flex items-center justify-between">
                  <span class="text-[2rem] font-extrabold leading-none tracking-tight text-brand-200 [font-variant-numeric:tabular-nums]">{{ s.n }}</span>
                  <span
                    class="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider"
                    :class="s.who === 'Rider' ? 'bg-[#fff1e6] text-[#c2410c]' : s.who === 'You' ? 'bg-brand-100 text-brand-700' : 'bg-field text-ink-muted'"
                  >{{ s.who }}</span>
                </div>
                <h3 class="mt-4 text-h2 font-extrabold tracking-tight">{{ s.title }}</h3>
                <p class="mt-2 text-body text-ink-muted">{{ s.text }}</p>
              </div>
              <!-- Top of a phone, cropped by the card -->
              <div class="mt-auto px-8 sm:px-10">
                <div class="mx-auto h-64 max-w-[15rem] overflow-hidden rounded-t-[1.9rem] bg-[#11160c] p-[6px] pb-0 shadow-[0_-8px_30px_-10px_rgb(21_30_10/0.35)] sm:h-72">
                  <img :src="s.img" width="780" height="1688" :alt="s.alt" loading="lazy" decoding="async" class="block h-auto w-full rounded-t-[1.5rem]" />
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- ── Features ───────────────────────────────────────── -->
      <section id="features" class="border-y border-line bg-surface py-16 sm:py-24">
        <div class="lp-container">
          <div class="grid gap-4 lg:grid-cols-2 lg:items-end">
            <div>
              <p class="lp-eyebrow">Everything in one place</p>
              <h2 class="mt-3 text-[1.875rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[2.75rem]">The whole business, not just the money</h2>
            </div>
            <p class="text-body-lg text-ink-muted lg:pb-1.5">Riders, motorbikes, maintenance, leave and expenses live next to the payments, so every report tells the full story.</p>
          </div>

          <div class="mt-10 grid overflow-hidden rounded-card border border-line sm:grid-cols-2 lg:grid-cols-4">
            <article
              v-for="f in features"
              :key="f.title"
              class="border-line bg-surface p-5 not-last:border-b sm:p-6 sm:[&:nth-child(odd)]:border-r sm:[&:nth-child(n+7)]:border-b-0 lg:border-r lg:[&:nth-child(4n)]:border-r-0 lg:[&:nth-child(n+5)]:border-b-0"
            >
              <span class="grid size-10 place-items-center rounded-control bg-brand-100 text-brand-700">
                <component :is="f.icon" class="size-5" aria-hidden="true" />
              </span>
              <h3 class="mt-4 text-h3 font-bold">{{ f.title }}</h3>
              <p class="mt-1.5 text-small leading-5 text-ink-muted">{{ f.text }}</p>
            </article>
          </div>
        </div>
      </section>

      <!-- ── Two apps, one ledger ───────────────────────────── -->
      <section class="py-16 sm:py-24">
        <div class="lp-container">
          <div class="max-w-2xl">
            <p class="lp-eyebrow">Two apps, one ledger</p>
            <h2 class="mt-3 text-[1.875rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[2.75rem]">Made for the owner and the rider</h2>
          </div>

          <div class="mt-10 grid gap-5 lg:grid-cols-2">
            <div class="relative overflow-hidden rounded-hero bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-6 text-white sm:p-9">
              <div class="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-white/5" aria-hidden="true" />
              <span class="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-caption font-bold uppercase tracking-wider"><Briefcase class="size-3.5" aria-hidden="true" /> Owner</span>
              <h3 class="mt-4 text-[1.5rem] font-extrabold leading-tight text-white sm:text-[1.875rem]">Run the fleet from your pocket</h3>
              <ul class="mt-5 grid gap-3">
                <li v-for="p in ownerPoints" :key="p" class="flex items-center gap-3 text-body font-semibold text-white/90">
                  <span class="grid size-6 shrink-0 place-items-center rounded-full bg-lime text-brand-950"><Check class="size-3.5" stroke-width="3" aria-hidden="true" /></span>
                  {{ p }}
                </li>
              </ul>
              <a :href="registerUrl" class="lp-btn lp-btn-lime mt-7 w-full sm:w-auto">Get started <ArrowRight class="size-4.5" aria-hidden="true" /></a>
            </div>

            <div class="relative overflow-hidden rounded-hero bg-[#141a2e] p-6 text-white sm:p-9">
              <div class="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-[#f97316]/10" aria-hidden="true" />
              <span class="inline-flex items-center gap-1.5 rounded-full bg-[#f97316]/15 px-2.5 py-1 text-caption font-bold uppercase tracking-wider text-[#fdba74]"><Bike class="size-3.5" aria-hidden="true" /> Rider</span>
              <h3 class="mt-4 text-[1.5rem] font-extrabold leading-tight text-white sm:text-[1.875rem]">Simple enough for every rider</h3>
              <ul class="mt-5 grid gap-3">
                <li v-for="p in riderPoints" :key="p.text" class="flex items-center gap-3 text-body font-semibold text-white/90">
                  <span class="grid size-6 shrink-0 place-items-center rounded-full bg-[#f97316] text-white"><component :is="p.icon" class="size-3.5" aria-hidden="true" /></span>
                  {{ p.text }}
                </li>
              </ul>
              <a :href="riderLogin" class="lp-btn mt-7 w-full bg-[#f97316] text-white shadow-[0_8px_20px_rgb(249_115_22/0.3)] hover:bg-[#ea580c] sm:w-auto">
                Rider sign in <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <!-- ── FAQ ────────────────────────────────────────────── -->
      <section id="faq" class="py-16 sm:py-24">
        <div class="lp-container grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div>
            <p class="lp-eyebrow">FAQ</p>
            <h2 class="mt-3 text-[1.875rem] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[2.75rem]">Good to know</h2>
            <p class="mt-4 text-body-lg text-ink-muted">Straight answers before you start.</p>
          </div>
          <div class="divide-y divide-line border-y border-line">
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
      <section class="pb-16 sm:pb-24">
        <div class="lp-container">
          <div class="lp-cta relative overflow-hidden rounded-hero bg-brand-950 px-6 py-12 text-center text-white sm:px-12 sm:py-20">
            <h2 class="relative mx-auto max-w-2xl text-[1.875rem] font-extrabold leading-[1.1] tracking-[-0.03em] text-white sm:text-[3rem]">
              Know where every shilling went. <span class="text-lime">Today.</span>
            </h2>
            <p class="relative mx-auto mt-4 max-w-lg text-body-lg text-white/70">Set up your fleet in an afternoon.</p>
            <div class="relative mx-auto mt-8 flex max-w-md flex-col justify-center gap-3 sm:max-w-none sm:flex-row">
              <a :href="registerUrl" class="lp-btn lp-btn-lime min-h-13 w-full px-6 sm:w-auto">
                Create your account
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="ownerLogin" class="lp-btn lp-btn-ghost-light min-h-13 w-full px-6 sm:w-auto">I already have an account</a>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- ── Footer ─────────────────────────────────────────── -->
    <footer class="border-t border-line bg-surface pt-12 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div class="lp-container grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-10">
        <div class="col-span-2 sm:col-span-1">
          <p class="text-[20px] font-extrabold leading-none tracking-[-0.035em] text-brand-950">
            Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
          </p>
          <p class="mt-3 max-w-xs text-small text-ink-muted">Fleet and rider management for Kenyan bodaboda businesses.</p>
        </div>
        <nav aria-label="Product">
          <p class="text-caption font-bold uppercase tracking-wider text-ink-faint">Product</p>
          <ul class="mt-3 grid gap-1 text-small font-semibold text-ink-muted">
            <li><a href="#how" class="inline-flex min-h-8 items-center hover:text-ink">How it works</a></li>
            <li><a href="#features" class="inline-flex min-h-8 items-center hover:text-ink">Features</a></li>
          </ul>
        </nav>
        <nav aria-label="Accounts">
          <p class="text-caption font-bold uppercase tracking-wider text-ink-faint">Accounts</p>
          <ul class="mt-3 grid gap-1 text-small font-semibold text-ink-muted">
            <li><a :href="registerUrl" class="inline-flex min-h-8 items-center hover:text-ink">Create account</a></li>
            <li><a :href="ownerLogin" class="inline-flex min-h-8 items-center hover:text-ink">Owner sign in</a></li>
            <li><a :href="riderLogin" class="inline-flex min-h-8 items-center hover:text-ink">Rider sign in</a></li>
          </ul>
        </nav>
      </div>
      <div class="lp-container mt-10">
        <p class="border-t border-line pt-6 text-caption text-ink-faint">© {{ year }} EndeshaPay · Built in Kenya for bodaboda businesses</p>
      </div>
    </footer>
  </div>
</template>
