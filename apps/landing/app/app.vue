<script setup lang="ts">
/**
 * endeshapay.com: the public landing page. Brand greens (deep olive, lime, soft canvas), the same
 * identity as the owner app. Built for phones first (360px up): every section is a single column
 * there, and the real app screens are shown large rather than as thumbnails.
 * Prerendered to plain HTML; the only script is the sign-in menu (a <details>, so it works without it).
 * Every image has its size set, so nothing jumps while loading; below the hero they load lazily.
 */
import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  Bike,
  Briefcase,
  ChartColumn,
  Check,
  ChevronDown,
  MapPin,
  Menu,
  Plane,
  ReceiptText,
  Target,
  Users,
  Wrench,
  X,
} from 'lucide-vue-next';

const config = useRuntimeConfig().public;
const ownerUrl = config.ownerUrl as string;
const riderUrl = config.riderUrl as string;
const siteUrl = config.siteUrl as string;
const registerUrl = `${ownerUrl}/register`;
const ownerLogin = `${ownerUrl}/login`;
const riderLogin = `${riderUrl}/login`;
const year = new Date().getFullYear();

const title = 'EndeshaPay: know which bodaboda riders paid, every day';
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
    { name: 'theme-color', content: '#141f08' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: `${siteUrl}/` },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: `${siteUrl}/shots/owner-reports.webp` },
    { name: 'twitter:card', content: 'summary_large_image' },
  ],
});

// ── Menus (sign-in chooser, phone menu): close on an outside click, Escape, or a tap on a link ──
const signIn = ref<HTMLDetailsElement | null>(null);
const menu = ref<HTMLDetailsElement | null>(null);
function closeMenus() {
  for (const el of [signIn.value, menu.value]) if (el) el.open = false;
}
function onDocument(e: Event) {
  for (const el of [signIn.value, menu.value]) {
    if (!el?.open) continue;
    if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) el.open = false;
  }
}
onMounted(() => {
  document.addEventListener('click', onDocument);
  document.addEventListener('keydown', onDocument);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocument);
  document.removeEventListener('keydown', onDocument);
});

const navLinks = [
  { href: '#how', label: 'How it works' },
  { href: '#owners', label: 'For owners' },
  { href: '#riders', label: 'For riders' },
  { href: '#faq', label: 'Questions' },
];
const signIns = [
  { href: ownerLogin, label: 'Fleet owner', hint: 'Owners and managers', icon: Briefcase, tone: 'bg-deep' },
  { href: riderLogin, label: 'Rider', hint: 'Pay, leave and messages', icon: Bike, tone: 'bg-brand-600' },
];

const stats = [
  { big: '10 sec', small: 'for a rider to report a payment' },
  { big: '1 tap', small: 'for you to approve it' },
  { big: '0', small: 'notebooks to keep' },
];

const steps = [
  {
    who: 'Rider',
    title: 'The rider taps “I’ve paid”',
    text: 'Right after sending M-Pesa, they enter the amount and the code. Ten seconds.',
    img: '/shots/rider-pay.webp',
    alt: 'Rider app: how much did you send?',
  },
  {
    who: 'You',
    title: 'You approve it in one tap',
    text: 'Each payment waits for you with its M-Pesa code. Nothing counts until you say so.',
    img: '/shots/owner-payments.webp',
    alt: 'Owner app: payments waiting for approval',
  },
  {
    who: 'Both of you',
    title: 'Balances update themselves',
    text: 'You and the rider see the same numbers: what’s paid, what’s owed and any credit.',
    img: '/shots/rider-home.webp',
    alt: 'Rider app: today’s target confirmed',
  },
];

const ownerPoints = [
  'Today’s collections the moment you open it',
  'Who has paid, who is late and who owes',
  'Managers with their own login',
  'On your phone or your laptop',
];

const features = [
  { icon: Target, title: 'Daily targets', text: 'Daily or weekly amounts, rest days and deadlines per rider. Arrears worked out for you.' },
  { icon: ReceiptText, title: 'M-Pesa codes', text: 'Every payment carries its transaction code, so checking against your messages is quick.' },
  { icon: BellRing, title: 'Phone alerts', text: 'Get a notification the moment a rider reports a payment or asks for leave.' },
  { icon: MapPin, title: 'Rider map', text: 'See where riders are while their app is open, and get told when someone leaves the work area.' },
  { icon: Users, title: 'Riders and bikes', text: 'Profiles, licences, and who rides which bike since when.' },
  { icon: Plane, title: 'Leave and sick-off', text: 'Riders ask from their phone. You decide, and always know who is on the road.' },
  { icon: Wrench, title: 'Service reminders', text: 'Log every service. Get warned before insurance or inspection runs out.' },
  { icon: ChartColumn, title: 'Simple reports', text: 'Collections, balances, expenses and profit per bike, by day, week or month.' },
];

const faqs = [
  { q: 'Do my riders need a smartphone?', a: 'Riders with a smartphone use the rider app in their browser and can add it to their home screen. For riders without one, you record their payments yourself.' },
  { q: 'Does it connect to M-Pesa?', a: 'Riders enter the M-Pesa code when they report a payment, and you approve it after checking your messages. EndeshaPay never touches your money.' },
  { q: 'Can a manager help me?', a: 'Yes. Add managers with their own login, and remove them or reset their password at any time.' },
  { q: 'Who can see my fleet’s data?', a: 'Only you and the people you add. Every fleet is kept separate, and riders see only their own records.' },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- ── Header: a floating white bar over the hero ───────── -->
    <header class="sticky top-0 z-40 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
      <div class="lp-container">
        <div class="relative flex h-14 items-center justify-between gap-2 rounded-full bg-white/95 pr-2 pl-3 text-deep shadow-[0_12px_32px_-12px_rgb(0_0_0/0.45)] ring-1 ring-black/5 backdrop-blur-md sm:pl-4">
          <a href="/" class="flex shrink-0 items-center gap-2" aria-label="EndeshaPay home">
            <img src="/favicon.svg" width="32" height="32" alt="" class="size-7.5 rounded-[0.55rem] min-[380px]:size-8" />
            <span class="text-[17px] leading-none font-extrabold tracking-[-0.04em] min-[380px]:text-[19px] sm:text-[20px]">Endesha<span class="text-brand-500">Pay</span></span>
          </a>

          <nav class="hidden items-center gap-0.5 text-small font-bold text-deep/65 lg:flex" aria-label="Sections">
            <a v-for="l in navLinks" :key="l.href" :href="l.href" class="rounded-full px-3.5 py-2 transition-colors hover:bg-canvas hover:text-deep">{{ l.label }}</a>
          </nav>

          <div class="flex items-center gap-1">
            <!-- Laptop: sign-in chooser -->
            <details ref="signIn" class="relative hidden lg:block">
              <summary class="inline-flex min-h-10 items-center gap-1 rounded-full px-3.5 text-small font-bold text-deep/80 hover:bg-canvas hover:text-deep">
                Sign in
                <ChevronDown class="size-4 text-deep/40" aria-hidden="true" />
              </summary>
              <div class="absolute right-0 mt-3 w-64 rounded-[1.25rem] bg-white p-1.5 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.5)] ring-1 ring-black/5">
                <a v-for="s in signIns" :key="s.href" :href="s.href" class="flex items-center gap-3 rounded-[0.9rem] px-3 py-2.5 hover:bg-canvas">
                  <span :class="['grid size-10 shrink-0 place-items-center rounded-full text-white', s.tone]"><component :is="s.icon" class="size-4.5" aria-hidden="true" /></span>
                  <span>
                    <span class="block text-small font-bold">{{ s.label }}</span>
                    <span class="block text-caption text-deep/60">{{ s.hint }}</span>
                  </span>
                </a>
              </div>
            </details>

            <a :href="registerUrl" class="hidden min-h-10 items-center gap-1.5 rounded-full bg-deep min-[360px]:inline-flex px-3.5 text-small font-extrabold whitespace-nowrap text-white sm:px-4 transition-colors hover:bg-deep-3">
              Get started
              <ArrowRight class="hidden size-4 sm:block" aria-hidden="true" />
            </a>

            <!-- Phone and tablet: one menu with the sections and both sign-ins -->
            <details ref="menu" class="group lg:hidden">
              <summary class="grid size-10 place-items-center rounded-full text-deep hover:bg-canvas" aria-label="Menu">
                <Menu class="size-5 group-open:hidden" aria-hidden="true" />
                <X class="hidden size-5 group-open:block" aria-hidden="true" />
              </summary>
              <div class="absolute inset-x-0 top-full mt-2 rounded-[1.5rem] bg-white p-2 text-deep shadow-[0_24px_60px_-20px_rgb(0_0_0/0.55)] ring-1 ring-black/5">
                <nav class="grid" aria-label="Sections">
                  <a v-for="l in navLinks" :key="l.href" :href="l.href" class="flex min-h-12 items-center rounded-[1rem] px-4 text-body-lg font-bold hover:bg-canvas" @click="closeMenus">{{ l.label }}</a>
                </nav>
                <p class="mt-2 border-t border-deep/8 px-4 pt-4 pb-1 text-caption font-extrabold tracking-[0.12em] text-deep/45 uppercase">Sign in</p>
                <div class="grid gap-1 sm:grid-cols-2">
                  <a v-for="s in signIns" :key="s.href" :href="s.href" class="flex items-center gap-3 rounded-[1rem] px-3 py-2.5 hover:bg-canvas">
                    <span :class="['grid size-10 shrink-0 place-items-center rounded-full text-white', s.tone]"><component :is="s.icon" class="size-4.5" aria-hidden="true" /></span>
                    <span>
                      <span class="block text-small font-bold">{{ s.label }}</span>
                      <span class="block text-caption text-deep/60">{{ s.hint }}</span>
                    </span>
                  </a>
                </div>
              </div>
            </details>
          </div>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- ── Hero ─────────────────────────────────────────────── -->
      <section class="lp-deep lp-deep-grid relative -mt-[calc(4.25rem+env(safe-area-inset-top))] overflow-hidden pt-[calc(5.25rem+env(safe-area-inset-top))] text-white">
        <div class="lp-container relative grid gap-6 pt-5 sm:gap-10 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-end lg:gap-6 lg:pt-20">
          <div class="lg:pb-24">
            <p class="hidden items-center gap-2 rounded-full border sm:inline-flex sm:mb-6 border-white/15 bg-white/6 py-1.5 pr-3.5 pl-2 text-small font-semibold text-white/85">
              <span class="rounded-full bg-accent px-2 py-0.5 text-caption font-extrabold text-deep">New</span>
              Phone alerts and a live rider map
            </p>
            <h1 class="text-[2.25rem] leading-[1] min-[360px]:text-[2.5rem] min-[400px]:text-[2.875rem] font-extrabold tracking-[-0.045em] sm:text-[4rem] lg:text-[4.25rem] xl:text-[4.75rem]">
              <span class="whitespace-nowrap">Know who paid.</span><br />
              <span class="text-accent">Every day.</span>
            </h1>
            <p class="mt-4 max-w-xl text-body-lg text-white/75 sm:mt-6 sm:text-[1.1875rem] sm:leading-8">
              <span class="sm:hidden">Riders report M-Pesa payments from their phone. You approve in one tap.</span>
              <span class="hidden sm:inline">The simple app for Kenyan bodaboda owners. Riders report M-Pesa payments from their phone, you approve in one tap, and every balance stays up to date.</span>
            </p>
            <div class="mt-6 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:mt-8 sm:flex sm:gap-3">
              <a :href="registerUrl" class="lp-btn lp-btn-accent px-4 whitespace-nowrap sm:px-6">
                Get started
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="riderLogin" class="lp-btn lp-btn-ghost-dark px-4 whitespace-nowrap sm:px-6">
                <Bike class="size-4.5 text-accent-2" aria-hidden="true" />
                I’m a rider
              </a>
            </div>
            <ul class="mt-7 hidden flex-wrap sm:flex gap-x-5 gap-y-2 text-small font-semibold text-white/65">
              <li v-for="p in ['Works on any smartphone', 'Nothing to install', 'Your data stays yours']" :key="p" class="flex items-center gap-1.5">
                <Check class="size-4 text-accent-2" stroke-width="3" aria-hidden="true" />
                {{ p }}
              </li>
            </ul>
          </div>

          <!-- Two real screens rising from the bottom edge, with the M-Pesa message that starts it all -->
          <div class="relative mx-auto h-[19rem] w-full max-w-[22rem] sm:h-[34rem] sm:max-w-[30rem] lg:h-[40rem] lg:max-w-none" aria-label="The EndeshaPay rider and owner apps">
            <div class="absolute top-14 right-0 w-[52%] rotate-[6deg] opacity-90 sm:top-16 lg:right-2 lg:w-[46%]">
              <div class="lp-phone">
                <img src="/shots/owner-payments.webp" width="780" height="1688" alt="Owner app: payments waiting for approval" decoding="async" />
              </div>
            </div>
            <div class="absolute top-6 left-[2%] w-[60%] sm:left-[6%] lg:left-[8%] lg:w-[52%]">
              <div class="lp-phone">
                <img src="/shots/rider-home.webp" width="780" height="1688" alt="Rider app: today’s target, confirmed" fetchpriority="high" decoding="async" />
              </div>
            </div>

            <!-- M-Pesa style message (illustration) -->
            <div class="lp-float absolute top-0 right-0 w-[74%] max-w-[17rem] rounded-[1.1rem] bg-white p-3 text-deep shadow-[0_20px_50px_-15px_rgb(0_0_0/0.6)] sm:top-4 sm:-right-2 lg:-right-4">
              <p class="flex items-center justify-between text-caption font-bold text-deep/55">
                <span class="flex items-center gap-1.5"><span class="grid size-5 place-items-center rounded-full bg-paid text-[9px] font-extrabold text-white">M</span>M-PESA</span>
                <span>7:42 AM</span>
              </p>
              <p class="mt-1.5 text-[12.5px] leading-[1.35]">
                <b>SLK4H7T2BX</b> Confirmed. Ksh500.00 sent to PETER KAMAU on 21/12/26 at 7:42 AM.
              </p>
            </div>

            <!-- …and what EndeshaPay does with it -->
            <div class="lp-float-late absolute bottom-16 left-0 flex items-center gap-2.5 rounded-full bg-white py-2 pr-4 pl-2 text-deep shadow-[0_20px_50px_-15px_rgb(0_0_0/0.6)] sm:bottom-24 lg:-left-6">
              <span class="grid size-8 shrink-0 place-items-center rounded-full bg-paid text-white"><BadgeCheck class="size-4.5" aria-hidden="true" /></span>
              <span class="text-small leading-tight">
                <b class="block">KES 500 approved</b>
                <span class="text-caption text-deep/60">Brian · just now</span>
              </span>
            </div>

            <!-- fade the phones into the next band -->
            <div class="pointer-events-none absolute inset-x-[-10%] bottom-0 h-24 bg-gradient-to-t from-deep to-transparent" aria-hidden="true" />
          </div>
        </div>
      </section>

      <!-- ── Numbers band ────────────────────────────────────── -->
      <section class="bg-accent text-deep" aria-label="EndeshaPay in numbers">
        <div class="lp-container grid grid-cols-3 divide-x divide-deep/15 py-6 sm:py-8">
          <div v-for="s in stats" :key="s.big" class="px-2 text-center sm:px-6">
            <p class="text-[1.625rem] leading-none font-extrabold tracking-[-0.04em] sm:text-[2.5rem]">{{ s.big }}</p>
            <p class="mx-auto mt-1.5 max-w-[11rem] text-caption leading-tight font-semibold text-deep/75 sm:text-small">{{ s.small }}</p>
          </div>
        </div>
      </section>

      <!-- ── How it works: each step with its real screen ────── -->
      <section id="how" class="py-16 sm:py-24">
        <div class="lp-container">
          <div class="max-w-2xl">
            <p class="lp-kicker">How it works</p>
            <h2 class="lp-h2 mt-3">From M-Pesa to your books in three steps</h2>
          </div>
          <ol class="mt-10 grid gap-5 md:grid-cols-3 md:gap-6">
            <li v-for="(s, i) in steps" :key="s.title" class="flex flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-[0_1px_0_rgb(14_20_36/0.06),0_20px_40px_-30px_rgb(14_20_36/0.4)]">
              <div class="p-6 pb-5">
                <div class="flex items-center gap-3">
                  <span class="text-[2.5rem] leading-none font-extrabold tracking-[-0.05em] text-brand-500">0{{ i + 1 }}</span>
                  <span class="rounded-full bg-canvas px-2.5 py-1 text-caption font-bold text-deep/70">{{ s.who }}</span>
                </div>
                <h3 class="mt-4 text-[1.375rem] leading-tight font-extrabold">{{ s.title }}</h3>
                <p class="mt-2 text-body text-deep/65">{{ s.text }}</p>
              </div>
              <div class="mt-auto h-72 overflow-hidden bg-deep px-10 pt-7 sm:h-80">
                <div class="lp-phone lp-screen-peek mx-auto max-w-[15rem]">
                  <img :src="s.img" width="780" height="1688" :alt="s.alt" loading="lazy" decoding="async" />
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- ── For owners ──────────────────────────────────────── -->
      <section id="owners" class="lp-deep relative overflow-hidden py-16 text-white sm:py-24">
        <div class="lp-container grid items-center gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div>
            <p class="lp-kicker text-accent-2">For owners</p>
            <h2 class="lp-h2 mt-3">Your whole fleet, in your pocket</h2>
            <p class="mt-4 max-w-lg text-body-lg text-white/70">Stop chasing riders on the phone and adding up messages at night. Open EndeshaPay and you already know.</p>
            <ul class="mt-7 grid gap-3.5">
              <li v-for="p in ownerPoints" :key="p" class="flex items-start gap-3 text-body-lg font-semibold text-white/90">
                <span class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-accent text-deep"><Check class="size-3.5" stroke-width="3.5" aria-hidden="true" /></span>
                {{ p }}
              </li>
            </ul>
            <a :href="registerUrl" class="lp-btn lp-btn-accent mt-9 w-full sm:w-auto">Create your account <ArrowRight class="size-4.5" aria-hidden="true" /></a>
          </div>

          <!-- Laptop with the real reports screen -->
          <div class="relative">
            <div class="rounded-t-[1.1rem] border border-white/15 bg-[#05070d] p-2 pb-0 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.8)] sm:p-3 sm:pb-0">
              <img src="/shots/owner-reports.webp" width="2560" height="1600" alt="Owner app on a laptop: collections report" loading="lazy" decoding="async" class="block h-auto w-full rounded-t-[0.6rem]" />
            </div>
            <div class="mx-[-4%] h-3 rounded-b-[1rem] bg-gradient-to-b from-[#3d4a2c] to-[#1c2410] sm:h-4" aria-hidden="true" />
          </div>
        </div>
      </section>

      <!-- ── For riders ──────────────────────────────────────── -->
      <section id="riders" class="py-16 sm:py-24">
        <div class="lp-container">
          <div class="grid overflow-hidden rounded-[2rem] bg-brand-600 text-white lg:grid-cols-2">
            <div class="p-7 sm:p-12 lg:py-16">
              <p class="text-caption font-extrabold tracking-[0.14em] text-white/80 uppercase">For riders</p>
              <h2 class="lp-h2 mt-3">Riders get their own simple app</h2>
              <p class="mt-4 max-w-md text-body-lg text-white/90">
                Report a payment in ten seconds, see today’s target and balance, and ask for leave or sick-off. No more “boss, did you get it?”
              </p>
              <a :href="riderLogin" class="lp-btn lp-btn-deep mt-8 w-full sm:w-auto"><Bike class="size-4.5 text-accent-2" aria-hidden="true" /> Open the rider app</a>
            </div>
            <div class="relative h-80 sm:h-96 lg:h-auto">
              <div class="absolute inset-x-0 top-2 mx-auto w-[62%] max-w-[17rem] lg:top-14">
                <div class="lp-phone">
                  <img src="/shots/rider-pay.webp" width="780" height="1688" alt="Rider app: reporting a payment" loading="lazy" decoding="async" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ── Everything else ─────────────────────────────────── -->
      <section id="features" class="pb-16 sm:pb-24">
        <div class="lp-container">
          <div class="max-w-2xl">
            <p class="lp-kicker">Everything in one place</p>
            <h2 class="lp-h2 mt-3">Built for how boda businesses really work</h2>
          </div>
          <div class="mt-10 grid gap-px overflow-hidden rounded-[1.5rem] bg-deep/8 sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:rounded-none sm:bg-transparent lg:grid-cols-4 lg:gap-4">
            <article v-for="f in features" :key="f.title" class="flex gap-3.5 bg-white p-4 sm:gap-4 sm:rounded-[1.25rem] sm:p-5 lg:flex-col">
              <span class="grid size-10 shrink-0 place-items-center rounded-[0.9rem] bg-accent-soft text-brand-600 sm:size-11"><component :is="f.icon" class="size-5" aria-hidden="true" /></span>
              <span>
                <h3 class="text-h3 font-extrabold">{{ f.title }}</h3>
                <p class="mt-1 text-small leading-5 text-deep/65">{{ f.text }}</p>
              </span>
            </article>
          </div>
        </div>
      </section>

      <!-- ── Questions ───────────────────────────────────────── -->
      <section id="faq" class="border-t border-deep/8 bg-canvas-2/60 py-16 sm:py-24">
        <div class="lp-container grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div>
            <p class="lp-kicker">Questions</p>
            <h2 class="lp-h2 mt-3">Good to know</h2>
          </div>
          <div class="divide-y divide-deep/10 border-y border-deep/10">
            <details v-for="f in faqs" :key="f.q" class="group">
              <summary class="flex min-h-16 items-center justify-between gap-4 py-4 text-body-lg font-extrabold">
                {{ f.q }}
                <span class="grid size-9 shrink-0 place-items-center rounded-full bg-white text-brand-600 transition-transform group-open:rotate-45">
                  <svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" /></svg>
                </span>
              </summary>
              <p class="pr-12 pb-5 text-body-lg text-deep/70">{{ f.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- ── Closing call to action ──────────────────────────── -->
      <section class="lp-deep lp-deep-grid relative overflow-hidden py-20 text-center text-white sm:py-28">
        <div class="lp-container relative">
          <p class="lp-kicker text-accent-2">Endesha biashara yako</p>
          <h2 class="lp-h2 mx-auto mt-3 max-w-2xl">Set up your fleet this afternoon</h2>
          <p class="mx-auto mt-4 max-w-md text-body-lg text-white/70">Add your bikes and riders, and they can start reporting payments today.</p>
          <div class="mx-auto mt-9 flex max-w-sm flex-col justify-center gap-3 sm:max-w-none sm:flex-row">
            <a :href="registerUrl" class="lp-btn lp-btn-accent">Get started <ArrowRight class="size-4.5" aria-hidden="true" /></a>
            <a :href="ownerLogin" class="lp-btn lp-btn-ghost-dark">I already have an account</a>
          </div>
        </div>
      </section>
    </main>

    <!-- ── Footer ──────────────────────────────────────────── -->
    <footer class="border-t border-white/8 bg-[#0b1205] pt-10 pb-[max(2rem,env(safe-area-inset-bottom))] text-white">
      <div class="lp-container flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p class="text-[20px] leading-none font-extrabold tracking-[-0.04em]">Endesha<span class="text-accent">Pay</span></p>
          <p class="mt-3 max-w-xs text-small text-white/55">Fleet and rider management for Kenyan bodaboda businesses.</p>
        </div>
        <nav aria-label="Accounts" class="flex flex-wrap gap-x-6 gap-y-1 text-small font-semibold text-white/65">
          <a :href="registerUrl" class="inline-flex min-h-11 items-center hover:text-white">Create account</a>
          <a :href="ownerLogin" class="inline-flex min-h-11 items-center hover:text-white">Owner sign in</a>
          <a :href="riderLogin" class="inline-flex min-h-11 items-center hover:text-white">Rider sign in</a>
        </nav>
      </div>
      <div class="lp-container mt-8">
        <p class="border-t border-white/8 pt-6 text-caption text-white/40">© {{ year }} EndeshaPay</p>
      </div>
    </footer>
  </div>
</template>
