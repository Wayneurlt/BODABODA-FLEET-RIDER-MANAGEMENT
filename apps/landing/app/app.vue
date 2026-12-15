<script setup lang="ts">
/**
 * endeshapay.com: the public landing page. Mobile-first (360px up): single column on phones,
 * two columns from lg. Prerendered, so everything here must render without the browser;
 * the only client-side behaviour is the sign-in menu and the monthly/yearly price switch.
 */
import {
  ArrowRight,
  Bell,
  Bike,
  Briefcase,
  CalendarCheck,
  ChartColumn,
  Check,
  ChevronDown,
  CircleCheck,
  Download,
  LogIn,
  Plane,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-vue-next';
import BmRiderIllustration from '../../../packages/ui/app/components/BmRiderIllustration.vue';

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
  'Track daily remittances, approve M-Pesa payments, manage riders, motorbikes, leave and maintenance in one place. Built for Kenyan bodaboda owners. 14 days free.';
useHead({
  title,
  link: [{ rel: 'canonical', href: `${siteUrl}/` }],
  meta: [
    { name: 'description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: `${siteUrl}/` },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { name: 'twitter:card', content: 'summary' },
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

const features = [
  { icon: Wallet, title: 'Daily remittance, tracked', text: 'Set each rider’s target, how often they pay and their rest days. Balances and arrears update on their own.' },
  { icon: ReceiptText, title: 'M-Pesa payments you approve', text: 'Riders send the M-Pesa code from their phone. You check it and approve or reject in one tap.' },
  { icon: Users, title: 'Riders and attendance', text: 'Profiles, licences and next of kin in one place, with an attendance calendar for every rider.' },
  { icon: Bike, title: 'Motorbikes and maintenance', text: 'Know who rides which bike. Get reminded before insurance or inspection runs out and log every service.' },
  { icon: Plane, title: 'Leave and sick-off', text: 'Riders apply from their phone and you approve, so you always know who is on the road.' },
  { icon: ChartColumn, title: 'Expenses and reports', text: 'Record expenses and incidents, then see what the fleet collected and spent, by month.' },
];

const steps = [
  { icon: UserPlus, title: 'Create your account', text: 'Sign up with your phone number. The first 14 days are free.' },
  { icon: Bike, title: 'Add bikes and riders', text: 'Each rider gets their own login, so they can see their target and report payments.' },
  { icon: CircleCheck, title: 'Approve and relax', text: 'Payments come to you for approval and the dashboard shows who is up to date.' },
];

const riderPoints = [
  { icon: Wallet, text: 'See today’s target and balance' },
  { icon: ReceiptText, text: 'Tell the owner “I’ve paid” with the M-Pesa code' },
  { icon: CalendarCheck, text: 'Apply for leave or sick-off' },
  { icon: Bell, text: 'Get the owner’s announcements' },
];

// Prices match the platform's subscription plans; yearly = 10 months (2 months free).
const billing = ref<'monthly' | 'yearly'>('monthly');
const plans = [
  { name: 'Starter', bikes: 'Up to 10 motorbikes', monthly: 1500, highlight: false },
  { name: 'Growth', bikes: 'Up to 30 motorbikes', monthly: 3500, highlight: true },
  { name: 'Fleet', bikes: 'Unlimited motorbikes', monthly: 7500, highlight: false },
];
const planIncludes = ['Unlimited riders', 'Rider app for every rider', 'Payments, leave and maintenance', 'Managers with their own login'];
const kes = (n: number) => `KES ${n.toLocaleString('en-KE')}`;

const faqs = [
  { q: 'Do my riders need a smartphone?', a: 'Riders with a smartphone use the rider app in their browser and can add it to their home screen. For riders without one, you record their payments yourself.' },
  { q: 'Does it connect to M-Pesa?', a: 'Riders enter the M-Pesa transaction code when they report a payment. You compare it with your M-Pesa messages and approve it. Nothing moves money for you.' },
  { q: 'What happens after the 14 days?', a: 'Choose a plan to keep going. If a subscription ends, adding riders and motorbikes is paused until you renew. Your records stay safe.' },
  { q: 'Can a manager help me run it?', a: 'Yes. Add managers with their own login, and remove them or reset their password at any time.' },
  { q: 'Who can see my fleet’s data?', a: 'Only you and the people you add. Every fleet’s data is kept separate, and riders see only their own records.' },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <!-- Header -->
    <header class="sticky top-0 z-30 border-b border-line/70 bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div class="lp-container flex h-16 items-center justify-between gap-3">
        <a href="/" class="shrink-0 text-[20px] font-extrabold leading-none tracking-[-0.03em] text-brand-950 sm:text-[22px]" aria-label="EndeshaPay home">
          Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
        </a>

        <nav class="hidden items-center gap-7 text-small font-semibold text-ink-muted md:flex" aria-label="Sections">
          <a href="#features" class="hover:text-ink">Features</a>
          <a href="#riders" class="hover:text-ink">For riders</a>
          <a href="#pricing" class="hover:text-ink">Pricing</a>
          <a href="#faq" class="hover:text-ink">Questions</a>
        </nav>

        <div class="flex items-center gap-2">
          <details ref="signIn" class="relative">
            <summary
              class="inline-flex min-h-10 items-center gap-1.5 rounded-control px-3 text-small font-bold text-ink hover:bg-hover"
              aria-label="Sign in"
            >
              <LogIn class="size-4" aria-hidden="true" />
              Sign in
              <ChevronDown class="size-4 text-ink-faint" aria-hidden="true" />
            </summary>
            <div class="absolute right-0 mt-2 w-60 overflow-hidden rounded-modal border border-line bg-surface p-1.5 shadow-pop">
              <a :href="ownerLogin" class="flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-hover">
                <span class="grid size-9 place-items-center rounded-control bg-brand-100 text-brand-700"><Briefcase class="size-4.5" aria-hidden="true" /></span>
                <span>
                  <span class="block text-small font-bold text-ink">Fleet owner</span>
                  <span class="block text-caption text-ink-muted">Owners and managers</span>
                </span>
              </a>
              <a :href="riderLogin" class="flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-hover">
                <span class="grid size-9 place-items-center rounded-control bg-[#fff1e6] text-[#c2410c]"><Bike class="size-4.5" aria-hidden="true" /></span>
                <span>
                  <span class="block text-small font-bold text-ink">Rider</span>
                  <span class="block text-caption text-ink-muted">Pay, leave and announcements</span>
                </span>
              </a>
            </div>
          </details>
          <a :href="registerUrl" class="lp-btn lp-btn-primary hidden min-h-10 px-4 text-small sm:inline-flex">Start free</a>
        </div>
      </div>
    </header>

    <main class="flex-1">
      <!-- Hero -->
      <section class="relative overflow-hidden bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 text-white">
        <div class="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-white/5" aria-hidden="true" />
        <div class="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full bg-brand-400/15" aria-hidden="true" />

        <div class="lp-container relative grid items-center gap-6 pt-10 pb-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:py-20">
          <div>
            <p class="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-caption font-bold uppercase tracking-wider text-brand-100">
              <span class="size-1.5 rounded-full bg-lime" aria-hidden="true" />
              For Kenyan bodaboda owners
            </p>
            <h1 class="mt-4 text-[2.125rem] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[2.75rem] lg:text-[3.5rem]">
              Your fleet, every shilling <span class="text-lime">accounted for.</span>
            </h1>
            <p class="mt-4 max-w-xl text-body-lg text-white/85">
              Track daily remittances, approve M-Pesa payments and keep riders and motorbikes in order, all from your phone.
            </p>

            <div class="mt-7 flex flex-col gap-3 sm:flex-row">
              <a :href="registerUrl" class="lp-btn lp-btn-lime w-full sm:w-auto">
                Start your 14-day free trial
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="riderLogin" class="lp-btn lp-btn-ghost-light w-full sm:w-auto">
                <Bike class="size-4.5" aria-hidden="true" />
                I’m a rider
              </a>
            </div>
            <p class="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-small text-white/75">
              <span class="inline-flex items-center gap-1.5"><Check class="size-4 text-lime" aria-hidden="true" /> 14 days free</span>
              <span class="inline-flex items-center gap-1.5"><Check class="size-4 text-lime" aria-hidden="true" /> Works on any phone</span>
              <span class="inline-flex items-center gap-1.5"><Check class="size-4 text-lime" aria-hidden="true" /> Prices in KES</span>
            </p>
          </div>

          <BmRiderIllustration waving class="mx-auto -mb-2 h-auto w-full max-w-[22rem] sm:max-w-[26rem] lg:max-w-[34rem]" />
        </div>
      </section>

      <!-- Features -->
      <section id="features" class="py-14 sm:py-20">
        <div class="lp-container">
          <div class="max-w-2xl">
            <p class="lp-eyebrow">What you get</p>
            <h2 class="mt-2 text-[1.75rem] font-extrabold leading-tight sm:text-[2.25rem]">Everything a bodaboda business runs on</h2>
            <p class="mt-3 text-body-lg text-ink-muted">No more notebooks and scattered M-Pesa messages. One place for money, riders and motorbikes.</p>
          </div>

          <div class="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            <!-- Phones: icon beside the text (half the scroll); sm+: icon above, as a card grid. -->
            <article v-for="f in features" :key="f.title" class="lp-card flex gap-4 p-4 sm:block sm:p-5">
              <span class="grid size-11 shrink-0 place-items-center rounded-control bg-brand-100 text-brand-700">
                <component :is="f.icon" class="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 class="text-h3 font-bold sm:mt-4">{{ f.title }}</h3>
                <p class="mt-1 text-body text-ink-muted sm:mt-1.5">{{ f.text }}</p>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- How it works -->
      <section class="border-y border-line bg-surface py-14 sm:py-20">
        <div class="lp-container">
          <p class="lp-eyebrow">How it works</p>
          <h2 class="mt-2 text-[1.75rem] font-extrabold leading-tight sm:text-[2.25rem]">Up and running in an afternoon</h2>
          <ol class="mt-8 grid gap-6 md:grid-cols-3 md:gap-8">
            <li v-for="(s, i) in steps" :key="s.title" class="flex gap-4 md:flex-col">
              <span class="relative grid size-12 shrink-0 place-items-center rounded-full bg-brand-700 text-white shadow-cta">
                <component :is="s.icon" class="size-5" aria-hidden="true" />
                <span class="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-lime text-[11px] font-extrabold text-brand-950">{{ i + 1 }}</span>
              </span>
              <div>
                <h3 class="text-h3 font-bold">{{ s.title }}</h3>
                <p class="mt-1 text-body text-ink-muted">{{ s.text }}</p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <!-- For riders (the rider app's own navy + orange look) -->
      <section id="riders" class="py-14 sm:py-20">
        <div class="lp-container">
          <div class="overflow-hidden rounded-hero bg-[#141a2e] text-white">
            <div class="grid gap-8 p-6 sm:p-10 lg:grid-cols-2 lg:items-center lg:p-14">
              <div>
                <p class="text-[1.75rem] font-extrabold leading-none tracking-[-0.03em]">
                  Endesha<span class="text-[#fb923c]">Pay</span><span class="text-[#fb923c]">.</span>
                </p>
                <h2 class="mt-4 text-[1.5rem] font-extrabold leading-tight text-white sm:text-[2rem]">An app your riders will actually use</h2>
                <p class="mt-3 text-body-lg text-white/75">
                  Simple screens, big buttons and only what a rider needs. It opens in the browser and can be added to the home screen. No app store needed.
                </p>
                <a :href="riderLogin" class="lp-btn mt-6 w-full bg-[#f97316] text-white shadow-[0_8px_20px_rgb(249_115_22/0.3)] hover:bg-[#ea580c] sm:w-auto">
                  Rider sign in
                  <ArrowRight class="size-4.5" aria-hidden="true" />
                </a>
              </div>
              <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <li v-for="p in riderPoints" :key="p.text" class="flex items-center gap-3 rounded-card bg-white/6 p-4 ring-1 ring-white/10">
                  <span class="grid size-10 shrink-0 place-items-center rounded-control bg-[#f97316]/15 text-[#fb923c]">
                    <component :is="p.icon" class="size-5" aria-hidden="true" />
                  </span>
                  <span class="text-body font-semibold">{{ p.text }}</span>
                </li>
                <li class="flex items-center gap-3 rounded-card bg-white/6 p-4 ring-1 ring-white/10">
                  <span class="grid size-10 shrink-0 place-items-center rounded-control bg-[#f97316]/15 text-[#fb923c]">
                    <Download class="size-5" aria-hidden="true" />
                  </span>
                  <span class="text-body font-semibold">Add it to the home screen like an app</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- Pricing -->
      <section id="pricing" class="border-t border-line bg-surface py-14 sm:py-20">
        <div class="lp-container">
          <div class="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div class="max-w-xl">
              <p class="lp-eyebrow">Pricing</p>
              <h2 class="mt-2 text-[1.75rem] font-extrabold leading-tight sm:text-[2.25rem]">Pay for the bikes you run</h2>
              <p class="mt-3 text-body-lg text-ink-muted">Every plan starts with 14 days free. Riders never pay.</p>
            </div>
            <div class="inline-flex self-start rounded-control bg-field p-1 sm:self-auto" role="radiogroup" aria-label="Billing period">
              <button
                v-for="b in (['monthly', 'yearly'] as const)"
                :key="b"
                type="button"
                role="radio"
                :aria-checked="billing === b"
                class="min-h-10 rounded-[10px] px-4 text-small font-bold transition-colors"
                :class="billing === b ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink'"
                @click="billing = b"
              >
                {{ b === 'monthly' ? 'Monthly' : 'Yearly' }}
                <span v-if="b === 'yearly'" class="ml-1 rounded-full bg-brand-100 px-1.5 py-0.5 text-[11px] text-brand-700">2 months free</span>
              </button>
            </div>
          </div>

          <div class="mt-8 grid gap-4 md:grid-cols-3">
            <article
              v-for="p in plans"
              :key="p.name"
              class="relative flex flex-col rounded-card border p-6"
              :class="p.highlight ? 'border-brand-600 bg-brand-50 shadow-pop' : 'border-line bg-surface shadow-card'"
            >
              <span v-if="p.highlight" class="absolute -top-3 left-6 rounded-full bg-brand-700 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                For growing fleets
              </span>
              <h3 class="text-h2 font-extrabold">{{ p.name }}</h3>
              <p class="mt-1 text-small font-semibold text-ink-muted">{{ p.bikes }}</p>
              <p class="mt-5 flex flex-wrap items-baseline gap-x-1.5">
                <span class="text-figure font-extrabold tracking-tight [font-variant-numeric:tabular-nums]">
                  {{ kes(billing === 'monthly' ? p.monthly : p.monthly * 10) }}
                </span>
                <span class="text-small text-ink-muted">/ {{ billing === 'monthly' ? 'month' : 'year' }}</span>
              </p>
              <ul class="mt-5 grid gap-2.5 text-body">
                <li v-for="item in planIncludes" :key="item" class="flex items-start gap-2">
                  <Check class="mt-0.5 size-4.5 shrink-0 text-brand-600" aria-hidden="true" />
                  {{ item }}
                </li>
              </ul>
              <a
                :href="registerUrl"
                class="lp-btn mt-6 w-full"
                :class="p.highlight ? 'lp-btn-primary' : 'border border-line bg-surface text-ink hover:bg-hover'"
              >
                Start free trial
              </a>
            </article>
          </div>
        </div>
      </section>

      <!-- FAQ -->
      <section id="faq" class="py-14 sm:py-20">
        <div class="lp-container grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <p class="lp-eyebrow">Questions</p>
            <h2 class="mt-2 text-[1.75rem] font-extrabold leading-tight sm:text-[2.25rem]">Good to know</h2>
            <p class="mt-3 text-body-lg text-ink-muted">Straight answers before you start.</p>
          </div>
          <div class="grid gap-3">
            <details v-for="f in faqs" :key="f.q" class="group lp-card px-5 py-4 open:shadow-pop">
              <summary class="flex min-h-8 items-center justify-between gap-4 text-body font-bold text-ink">
                {{ f.q }}
                <ChevronDown class="size-5 shrink-0 text-ink-faint transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p class="mt-2.5 text-body text-ink-muted">{{ f.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- Closing call to action -->
      <section class="pb-14 sm:pb-20">
        <div class="lp-container">
          <div class="relative overflow-hidden rounded-hero bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 px-6 py-10 text-center text-white sm:px-12 sm:py-14">
            <div class="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-white/5" aria-hidden="true" />
            <ShieldCheck class="relative mx-auto size-10 text-lime" aria-hidden="true" />
            <h2 class="relative mt-4 text-[1.625rem] font-extrabold leading-tight text-white sm:text-[2.25rem]">Know where every shilling went, today</h2>
            <p class="relative mx-auto mt-3 max-w-lg text-body-lg text-white/80">Set up your fleet in minutes. Try everything free for 14 days.</p>
            <div class="relative mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <a :href="registerUrl" class="lp-btn lp-btn-lime w-full sm:w-auto">
                Create your account
                <ArrowRight class="size-4.5" aria-hidden="true" />
              </a>
              <a :href="ownerLogin" class="lp-btn lp-btn-ghost-light w-full sm:w-auto">I already have an account</a>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="border-t border-line bg-surface pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8">
      <div class="lp-container flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p class="text-[18px] font-extrabold leading-none tracking-[-0.03em] text-brand-950">
            Endesha<span class="text-brand-500">Pay</span><span class="text-brand-500">.</span>
          </p>
          <p class="mt-2 text-small text-ink-muted">© {{ year }} EndeshaPay · Built for Kenyan bodaboda businesses</p>
        </div>
        <nav class="flex flex-wrap gap-x-6 gap-y-2 text-small font-semibold text-ink-muted" aria-label="Footer">
          <a :href="ownerLogin" class="inline-flex min-h-8 items-center hover:text-ink">Owner sign in</a>
          <a :href="riderLogin" class="inline-flex min-h-8 items-center gap-1.5 hover:text-ink"><Smartphone class="size-4" aria-hidden="true" /> Rider sign in</a>
          <a :href="registerUrl" class="inline-flex min-h-8 items-center hover:text-ink">Create account</a>
        </nav>
      </div>
    </footer>
  </div>
</template>
