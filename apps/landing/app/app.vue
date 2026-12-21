<script setup lang="ts">
/**
 * endeshapay.com: the public landing page. Plain and practical on purpose: light page, flat
 * real screenshots, specific wording, ordinary buttons. Mobile-first (360px up).
 * Prerendered to plain HTML; the only script closes the two menus (both are <details>, so
 * they work without it). Every image has its size set, so nothing jumps while loading.
 */
import { Bike, Briefcase, ChevronDown, Menu, X } from 'lucide-vue-next';

const config = useRuntimeConfig().public;
const ownerUrl = config.ownerUrl as string;
const riderUrl = config.riderUrl as string;
const siteUrl = config.siteUrl as string;
const registerUrl = `${ownerUrl}/register`;
const ownerLogin = `${ownerUrl}/login`;
const riderLogin = `${riderUrl}/login`;
const year = new Date().getFullYear();

const title = 'EndeshaPay: daily payments from your bodaboda riders, in one place';
const description =
  'Riders pay by M-Pesa as usual and enter the code in EndeshaPay. You approve it, and every balance updates. Made for bodaboda owners in Kenya.';
useHead({
  title,
  link: [
    { rel: 'canonical', href: `${siteUrl}/` },
    { rel: 'preload', as: 'image', href: '/shots/rider-home.webp', type: 'image/webp' },
  ],
  meta: [
    { name: 'description', content: description },
    { name: 'theme-color', content: '#ffffff' },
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
  { href: '#day', label: 'How it works' },
  { href: '#owners', label: 'For owners' },
  { href: '#riders', label: 'For riders' },
  { href: '#faq', label: 'Questions' },
];
const signIns = [
  { href: ownerLogin, label: 'Fleet owner', hint: 'Owners and managers', icon: Briefcase },
  { href: riderLogin, label: 'Rider', hint: 'Payments and leave', icon: Bike },
];

// A normal day, told with times rather than slogans.
const day = [
  {
    time: '7:40 am',
    text: 'Brian sends his KES 500 by M-Pesa as usual. Then he opens EndeshaPay, taps “I’ve paid” and types the M-Pesa code.',
    img: '/shots/rider-pay.webp',
    alt: 'Rider app: entering the amount sent',
  },
  {
    time: '7:41 am',
    text: 'You get a notification. You compare the code with the M-Pesa message on your phone and approve the payment.',
    img: '/shots/owner-payments.webp',
    alt: 'Owner app: payments waiting for approval',
  },
  {
    time: '9:00 pm',
    text: 'The day closes. Brian’s target shows as paid. Anyone who hasn’t paid shows as late, with the amount they owe.',
    img: '/shots/rider-home.webp',
    alt: 'Rider app: today’s target paid',
  },
];

const included = [
  { title: 'Daily or weekly targets', text: 'Set an amount per rider, with rest days and a deadline. Arrears and credit are worked out for you.' },
  { title: 'The M-Pesa code on every payment', text: 'Nothing counts until you approve it, and the code makes it quick to check.' },
  { title: 'Notifications on your phone', text: 'When a rider reports a payment, asks for leave or reports an incident.' },
  { title: 'A map of your riders', text: 'See where riders are while their app is open, and get told if someone leaves the work area.' },
  { title: 'Riders and bikes', text: 'Licences, number plates, and who has ridden which bike and since when.' },
  { title: 'Leave and sick days', text: 'Riders ask from their phone and you answer, so you know who is on the road.' },
  { title: 'Service and insurance reminders', text: 'Log each service. You’re reminded before insurance or inspection runs out.' },
  { title: 'Reports you can download', text: 'Collections, balances, expenses and profit per bike. Each one downloads as a CSV file that opens in Excel.' },
];

const faqs = [
  { q: 'Do my riders need a smartphone?', a: 'Riders with a smartphone use the rider app in the phone’s browser and can add it to the home screen. For riders without one, you record their payments yourself.' },
  { q: 'Does it take money from M-Pesa?', a: 'No. Riders keep paying you directly by M-Pesa. EndeshaPay only records the payment and its code so you can check and approve it.' },
  { q: 'Can someone help me run it?', a: 'Yes. Add a manager with their own login. You can remove them or reset their password at any time.' },
  { q: 'Who can see my fleet’s data?', a: 'Only you and the people you add. Each fleet is kept separate, and riders only see their own records.' },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- ── Header ──────────────────────────────────────────── -->
    <header class="sticky top-0 z-40 border-b border-line bg-white pt-[env(safe-area-inset-top)]">
      <div class="lp-container relative flex h-16 items-center justify-between gap-3">
        <a href="/" class="flex shrink-0 items-center gap-2.5" aria-label="EndeshaPay home">
          <img src="/favicon.svg" width="30" height="30" alt="" class="size-7.5 rounded-[0.5rem]" />
          <span class="text-[19px] leading-none font-extrabold tracking-[-0.02em]">Endesha<span class="text-leaf">Pay</span></span>
        </a>

        <nav class="hidden items-center gap-6 text-body font-semibold text-ink-2 lg:flex" aria-label="Sections">
          <a v-for="l in navLinks" :key="l.href" :href="l.href" class="hover:text-ink hover:underline hover:underline-offset-4">{{ l.label }}</a>
        </nav>

        <div class="flex items-center gap-2">
          <details ref="signIn" class="relative hidden lg:block">
            <summary class="inline-flex min-h-10 items-center gap-1 px-2 text-body font-semibold text-ink-2 hover:text-ink">
              Sign in
              <ChevronDown class="size-4" aria-hidden="true" />
            </summary>
            <div class="absolute right-0 mt-3 w-60 rounded-[0.75rem] border border-line bg-white p-1 shadow-[0_8px_24px_rgb(0_0_0/0.08)]">
              <a v-for="s in signIns" :key="s.href" :href="s.href" class="flex items-center gap-3 rounded-[0.5rem] px-3 py-2.5 hover:bg-paper">
                <component :is="s.icon" class="size-5 text-green-2" aria-hidden="true" />
                <span>
                  <span class="block text-body font-bold">{{ s.label }}</span>
                  <span class="block text-small text-ink-3">{{ s.hint }}</span>
                </span>
              </a>
            </div>
          </details>
          <a :href="registerUrl" class="lp-btn lp-btn-primary min-h-10 px-4 text-small whitespace-nowrap sm:text-body">Create account</a>

          <details ref="menu" class="group lg:hidden">
            <summary class="grid size-10 place-items-center rounded-[0.5rem] text-ink hover:bg-paper" aria-label="Menu">
              <Menu class="size-5.5 group-open:hidden" aria-hidden="true" />
              <X class="hidden size-5.5 group-open:block" aria-hidden="true" />
            </summary>
            <div class="absolute inset-x-0 top-full border-b border-line bg-white px-5 pt-2 pb-5 shadow-[0_12px_24px_rgb(0_0_0/0.06)] sm:px-6">
              <nav class="grid" aria-label="Sections">
                <a v-for="l in navLinks" :key="l.href" :href="l.href" class="flex min-h-12 items-center border-b border-line text-body-lg font-semibold" @click="closeMenus">{{ l.label }}</a>
              </nav>
              <p class="mt-4 text-small font-semibold text-ink-3">Sign in</p>
              <div class="mt-2 grid grid-cols-2 gap-2">
                <a v-for="s in signIns" :key="s.href" :href="s.href" class="lp-btn lp-btn-secondary">
                  <component :is="s.icon" class="size-4.5 text-green-2" aria-hidden="true" />
                  {{ s.label }}
                </a>
              </div>
            </div>
          </details>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- ── Hero ─────────────────────────────────────────────── -->
      <section class="border-b border-line bg-white">
        <div class="lp-container grid gap-8 pt-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-14 lg:py-20">
          <div>
            <h1 class="text-[2.375rem] leading-[1.1] text-green sm:text-[3.25rem] lg:text-[3.75rem]">Know which riders have paid today.</h1>
            <p class="mt-4 max-w-xl text-ink-2 sm:mt-5 sm:text-[1.1875rem] sm:leading-8">
              Riders pay you by M-Pesa as usual, then enter the code in EndeshaPay. You check it and approve it, and every balance updates.
            </p>
            <div class="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4 sm:mt-8">
              <a :href="registerUrl" class="lp-btn lp-btn-primary px-6">Create a fleet account</a>
              <a :href="riderLogin" class="lp-link text-body">I’m a rider, sign in</a>
            </div>
            <p class="mt-5 text-small text-ink-3">Works in the phone’s browser. Nothing to download.</p>
          </div>

          <!-- The rider's screen and the owner's screen, side by side and flat -->
          <div class="-mb-px grid h-[17rem] grid-cols-2 gap-3 overflow-hidden sm:h-[24rem] sm:gap-5 lg:mb-0 lg:h-auto lg:overflow-visible">
            <figure class="self-start">
              <div class="lp-phone">
                <img src="/shots/rider-home.webp" width="780" height="1688" alt="Rider app: today’s target and balance" fetchpriority="high" decoding="async" />
              </div>
              <figcaption class="mt-3 hidden text-small text-ink-3 lg:block">What the rider sees</figcaption>
            </figure>
            <figure class="self-start sm:mt-10">
              <div class="lp-phone">
                <img src="/shots/owner-payments.webp" width="780" height="1688" alt="Owner app: payments to approve" decoding="async" />
              </div>
              <figcaption class="mt-3 hidden text-small text-ink-3 lg:block">What you see</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <!-- ── A normal day ─────────────────────────────────────── -->
      <section id="day" class="py-14 sm:py-20">
        <div class="lp-container">
          <h2 class="lp-h2 max-w-2xl text-green">A normal day with EndeshaPay</h2>
          <p class="mt-3 max-w-2xl text-ink-2">Brian rides one of your bikes and owes KES 500 a day by 9 pm.</p>

          <ol class="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            <li v-for="d in day" :key="d.time" class="border-t-2 border-green pt-4">
              <p class="text-body font-bold text-green-2 tabular-nums">{{ d.time }}</p>
              <p class="mt-2 text-ink">{{ d.text }}</p>
              <div class="mt-5 h-64 overflow-hidden sm:h-72">
                <div class="lp-phone mx-auto max-w-[14rem] md:mx-0">
                  <img :src="d.img" width="780" height="1688" :alt="d.alt" loading="lazy" decoding="async" />
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- ── For owners ──────────────────────────────────────── -->
      <section id="owners" class="border-y border-line bg-white py-14 sm:py-20">
        <div class="lp-container grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center lg:gap-14">
          <div>
            <h2 class="lp-h2 text-green">Your bikes, riders and money in one place</h2>
            <p class="mt-4 text-ink-2">
              Open it in the morning and you see what has come in today, who is late, and what each bike has earned this month.
            </p>
            <p class="mt-3 text-ink-2">
              If someone helps you run the fleet, add them as a manager with their own login. It works on your phone and on a laptop.
            </p>
            <a :href="registerUrl" class="lp-btn lp-btn-primary mt-7">Create a fleet account</a>
          </div>
          <figure>
            <img src="/shots/owner-reports.webp" width="2560" height="1600" alt="Owner app on a laptop: collections report" loading="lazy" decoding="async" class="block h-auto w-full rounded-[0.6rem] border border-line" />
            <figcaption class="mt-3 text-small text-ink-3">The collections report on a laptop.</figcaption>
          </figure>
        </div>
      </section>

      <!-- ── What's included ─────────────────────────────────── -->
      <section class="py-14 sm:py-20">
        <div class="lp-container">
          <h2 class="lp-h2 text-green">What’s included</h2>
          <dl class="mt-8 grid border-t border-line sm:grid-cols-2 sm:gap-x-12">
            <div v-for="f in included" :key="f.title" class="border-b border-line py-5">
              <dt class="font-bold">{{ f.title }}</dt>
              <dd class="mt-1 text-body text-ink-2">{{ f.text }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- ── For riders ──────────────────────────────────────── -->
      <section id="riders" class="border-y border-line bg-white py-14 sm:py-20">
        <div class="lp-container grid gap-10 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:items-center">
          <div>
            <h2 class="lp-h2 text-green">Riders see their own balance</h2>
            <p class="mt-4 max-w-xl text-ink-2">
              The rider app shows today’s target, what has been paid and any credit. From there a rider can report a payment, ask for leave or report sick.
            </p>
            <p class="mt-3 max-w-xl text-ink-2">It opens in the browser, and riders can add it to their home screen like any other app.</p>
            <a :href="riderLogin" class="lp-btn lp-btn-secondary mt-7"><Bike class="size-4.5 text-green-2" aria-hidden="true" /> Rider sign in</a>
          </div>
          <div class="h-80 overflow-hidden md:h-[26rem]">
            <div class="lp-phone mx-auto max-w-[15rem]">
              <img src="/shots/rider-pay.webp" width="780" height="1688" alt="Rider app: reporting a payment" loading="lazy" decoding="async" />
            </div>
          </div>
        </div>
      </section>

      <!-- ── Questions ───────────────────────────────────────── -->
      <section id="faq" class="py-14 sm:py-20">
        <div class="lp-container max-w-3xl">
          <h2 class="lp-h2 text-green">Questions owners ask</h2>
          <div class="mt-8 border-t border-line">
            <details v-for="f in faqs" :key="f.q" class="group border-b border-line">
              <summary class="flex min-h-15 items-center justify-between gap-4 py-4 font-bold">
                {{ f.q }}
                <ChevronDown class="size-5 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p class="pb-5 text-ink-2">{{ f.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- ── Last call ───────────────────────────────────────── -->
      <section class="bg-green py-14 text-white sm:py-16">
        <div class="lp-container flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 class="lp-h2 text-white">Ready to add your fleet?</h2>
            <p class="mt-2 text-white/80">Add your bikes and riders, then send each rider their login.</p>
          </div>
          <a :href="registerUrl" class="lp-btn shrink-0 bg-white px-6 text-green hover:bg-paper">Create a fleet account</a>
        </div>
      </section>
    </main>

    <!-- ── Footer ──────────────────────────────────────────── -->
    <footer class="bg-white pt-10 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div class="lp-container flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p class="flex items-center gap-2 text-[18px] leading-none font-extrabold tracking-[-0.02em]">
            <img src="/favicon.svg" width="24" height="24" alt="" class="size-6 rounded-[0.4rem]" />
            <span>Endesha<span class="text-leaf">Pay</span></span>
          </p>
          <p class="mt-3 max-w-xs text-small text-ink-3">Payments, riders and bikes for bodaboda owners in Kenya.</p>
        </div>
        <nav aria-label="Accounts" class="flex flex-wrap gap-x-6 gap-y-1 text-body font-semibold text-ink-2">
          <a :href="registerUrl" class="inline-flex min-h-11 items-center hover:text-ink">Create account</a>
          <a :href="ownerLogin" class="inline-flex min-h-11 items-center hover:text-ink">Owner sign in</a>
          <a :href="riderLogin" class="inline-flex min-h-11 items-center hover:text-ink">Rider sign in</a>
        </nav>
      </div>
      <div class="lp-container mt-8">
        <p class="border-t border-line pt-6 text-small text-ink-3">© {{ year }} EndeshaPay</p>
      </div>
    </footer>
  </div>
</template>
