<script setup lang="ts">
import { AlertCircle, Bike, CalendarPlus, CheckCircle2, ChevronRight, Clock3, HandCoins, Megaphone, PartyPopper, ReceiptText, Siren } from 'lucide-vue-next';
import { fromCents, toCents } from '@endeshapay/shared';

useHead({ title: 'Home · EndeshaPay Rider' });
definePageMeta({ width: 'wide' });

const { data, loading, error, refresh } = useRiderDashboard();
const fmt = useFormat();
const text = useRiderText();
const online = useOnline();

onMounted(() => refresh());
watch(online, (now, before) => {
  if (now && !before) refresh({ force: true });
});

const d = computed(() => data.value);
const cents = (v: string | undefined | null) => (v ? toCents(v) : 0);

/**
 * The one question a rider opens the app for: "have I paid today?"
 * Every state gets one colour, one icon and one short sentence.
 */
const today = computed(() => {
  const x = d.value;
  if (!x) return null;
  const t = x.today;
  if (t.isRestDay) return { kind: 'rest' as const };
  if (!x.schedule) return { kind: 'unset' as const };
  const due = cents(t.due);
  if (due <= 0 || t.status === 'WAIVED') return { kind: 'free' as const };
  const left = Math.max(0, due - cents(t.approved) - cents(t.pending));
  if (t.status === 'SETTLED' || cents(t.approved) >= due) return { kind: 'paid' as const };
  if (left === 0) return { kind: 'waiting' as const };
  return { kind: 'send' as const, left: fromCents(left) };
});

/** Money owed from earlier days (today is already shown above), or credit. */
const balance = computed(() => {
  const x = d.value;
  if (!x) return null;
  const net = cents(x.net);
  if (net < 0) return { kind: 'credit' as const, amount: fromCents(-net) };
  const todayUnconfirmed = x.today.isRestDay ? 0 : Math.max(0, cents(x.today.due) - cents(x.today.approved));
  const earlier = net - todayUnconfirmed;
  if (earlier > 0) return { kind: 'owe' as const, amount: fromCents(earlier) };
  return null;
});

const dueTime = computed(() => d.value?.schedule?.dueTime ?? null);
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- First load -->
    <template v-if="!d && loading">
      <BmSkeleton class="h-56 rounded-[28px]" />
      <BmSkeleton class="h-20 rounded-card" />
    </template>

    <div v-else-if="!d && error" class="rounded-card border border-line bg-surface p-6 text-center">
      <AlertCircle class="mx-auto size-8 text-danger" aria-hidden="true" />
      <p class="mt-2 text-body-lg font-semibold">We couldn't load your page</p>
      <p class="mt-1 text-body text-ink-muted">{{ error }}</p>
      <BmButton class="mt-4" variant="secondary" size="lg" @click="refresh">Try again</BmButton>
    </div>

    <template v-else-if="d && today">
      <RiderWelcome />

      <p v-if="!d.rider.canAct" role="status" class="rounded-card bg-neutral-bg px-4 py-3 text-body text-neutral">
        Your account can only look at history right now. Talk to your boss if this is a mistake.
      </p>

      <!-- Laptop greeting (phones show it in RiderHeader) -->
      <div class="hidden lg:block">
        <h1 class="text-h1 font-extrabold tracking-tight">Habari, {{ text.firstName(d.rider.fullName) }}</h1>
        <p class="mt-0.5 text-body text-ink-muted">{{ d.organization.name }}</p>
      </div>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6 [&>*]:min-w-0">
        <div class="flex flex-col gap-4 lg:col-span-7">
          <!-- TODAY: the answer, then the one button -->
          <section aria-labelledby="today-h" class="rider-night rounded-[28px] p-5 shadow-[0_12px_32px_rgb(20_26_46/0.28)]" data-guide="today">
            <div class="flex items-center justify-between gap-2">
              <h2 id="today-h" class="text-body font-semibold text-white/70">Today</h2>
              <span class="rounded-full bg-white/10 px-2.5 py-0.5 text-small text-white/80">{{ fmt.date(d.today.date) }}</span>
            </div>

            <div v-if="today.kind === 'send'" class="mt-2">
              <p class="text-body-lg text-white/80">Send to your boss</p>
              <p class="text-figure-xl font-extrabold tracking-tight text-white">{{ fmt.money(today.left) }}</p>
              <p v-if="dueTime" class="mt-1 flex items-center gap-1.5 text-body text-white/75">
                <Clock3 class="size-4" aria-hidden="true" /> by {{ dueTime }} today
              </p>
            </div>

            <div v-else class="mt-3 flex items-center gap-3">
              <span
                class="flex size-14 shrink-0 items-center justify-center rounded-full"
                :class="{
                  'bg-[#5fd08a]/20 text-[#7fe0a3]': today.kind === 'paid',
                  'bg-[#f2c35b]/20 text-[#f7c66a]': today.kind === 'waiting',
                  'bg-white/10 text-brand-400': today.kind === 'rest' || today.kind === 'free' || today.kind === 'unset',
                }"
              >
                <CheckCircle2 v-if="today.kind === 'paid'" class="size-8" aria-hidden="true" />
                <Clock3 v-else-if="today.kind === 'waiting'" class="size-8" aria-hidden="true" />
                <PartyPopper v-else class="size-8" aria-hidden="true" />
              </span>
              <div class="min-w-0">
                <p class="text-h2 font-extrabold text-white">
                  {{
                    today.kind === 'paid' ? 'Today is paid'
                    : today.kind === 'waiting' ? 'Waiting for boss'
                    : today.kind === 'rest' ? 'Rest day'
                    : today.kind === 'free' ? 'Nothing to pay today'
                    : 'No target yet'
                  }}
                </p>
                <p class="text-body text-white/75">
                  {{
                    today.kind === 'paid' ? `Boss confirmed ${fmt.money(d.today.approved)}. Well done!`
                    : today.kind === 'waiting' ? `You sent ${fmt.money(d.today.pending)}. Your boss will confirm it.`
                    : today.kind === 'rest' ? 'Enjoy your day off.'
                    : today.kind === 'free' ? 'Your boss does not need money from you today.'
                    : 'Your boss has not set your daily amount yet.'
                  }}
                </p>
              </div>
            </div>

            <BmButton
              v-if="d.rider.canAct && (today.kind === 'send' || balance?.kind === 'owe')"
              to="/pay"
              size="lg"
              block
              class="mt-5 !h-14 !text-body-lg"
              data-guide="pay"
            >
              <HandCoins class="size-6" aria-hidden="true" /> I've paid
            </BmButton>
          </section>

          <!-- Earlier days -->
          <NuxtLink
            v-if="balance"
            to="/payments"
            class="flex items-center gap-3 rounded-card p-4"
            :class="balance.kind === 'owe' ? 'bg-danger-bg' : 'bg-brand-100'"
          >
            <AlertCircle v-if="balance.kind === 'owe'" class="size-6 shrink-0 text-danger" aria-hidden="true" />
            <CheckCircle2 v-else class="size-6 shrink-0 text-brand-700" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="block font-bold" :class="balance.kind === 'owe' ? 'text-danger' : 'text-brand-700'">
                {{ balance.kind === 'owe' ? `${fmt.money(balance.amount)} still owed from earlier days` : `You have ${fmt.money(balance.amount)} extra` }}
              </span>
              <span class="block text-small text-ink-muted">
                {{ balance.kind === 'owe' ? 'Tap to see your history.' : 'It will count towards your next payment.' }}
              </span>
            </span>
          </NuxtLink>

          <!-- Waiting for boss -->
          <section v-if="d.pendingDeclarations.length" aria-labelledby="pending-h" class="flex flex-col gap-2">
            <h2 id="pending-h" class="flex items-center gap-2 px-1 text-h3 font-bold">
              <Clock3 class="size-5 text-warning" aria-hidden="true" /> Waiting for boss
            </h2>
            <RiderPendingCard v-for="p in d.pendingDeclarations" :key="p.id" :payment="p" />
          </section>

          <!-- Bike trouble: one tap away, because after a crash this is where a rider looks first -->
          <NuxtLink
            v-if="d.rider.canAct && (d.features?.incidents !== false || (d.features?.maintenance !== false && d.motorbike))"
            to="/bike"
            class="flex min-h-16 items-center gap-3 rounded-card border border-line bg-surface p-4 hover:bg-hover"
          >
            <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-danger-bg text-danger">
              <Siren class="size-6" aria-hidden="true" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-body-lg font-bold leading-tight">Bike problem or repair?</span>
              <span class="block text-small text-ink-muted">Report it to your boss with photos</span>
            </span>
            <ChevronRight class="size-5 shrink-0 text-ink-faint" aria-hidden="true" />
          </NuxtLink>

          <RiderLocationCard compact />
        </div>

        <div class="flex flex-col gap-4 lg:col-span-5">
          <!-- Two big shortcuts -->
          <div class="grid grid-cols-2 gap-3">
            <NuxtLink to="/time-off/new" class="flex min-h-24 flex-col justify-between rounded-card border border-line bg-surface p-4 hover:bg-hover" data-guide="dayoff">
              <CalendarPlus class="size-7 text-brand-600" aria-hidden="true" />
              <span class="leading-tight"><span class="block text-body-lg font-bold">Day off</span><span class="block text-small text-ink-muted">Ask your boss</span></span>
            </NuxtLink>
            <NuxtLink to="/payments" class="flex min-h-24 flex-col justify-between rounded-card border border-line bg-surface p-4 hover:bg-hover">
              <ReceiptText class="size-7 text-brand-600" aria-hidden="true" />
              <span class="leading-tight"><span class="block text-body-lg font-bold">History</span><span class="block text-small text-ink-muted">Payments and calendar</span></span>
            </NuxtLink>
          </div>

          <!-- Latest message from the boss -->
          <NuxtLink
            v-if="d.latestAnnouncement"
            to="/announcements"
            class="flex gap-3 rounded-card border border-line bg-surface p-4 hover:bg-hover"
          >
            <Megaphone class="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden="true" />
            <div class="min-w-0">
              <p class="text-small font-semibold text-ink-muted">From your boss · {{ fmt.relative(d.latestAnnouncement.publishedAt) }}</p>
              <p class="font-bold">{{ d.latestAnnouncement.title }}</p>
              <p class="line-clamp-2 text-body text-ink-muted">{{ d.latestAnnouncement.body }}</p>
            </div>
          </NuxtLink>

          <!-- Bike and terms, one quiet line -->
          <p class="flex items-start gap-2 px-1 text-small text-ink-muted">
            <Bike class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              {{ d.motorbike ? `Your bike: ${d.motorbike.registrationNumber}` : 'No bike given to you yet' }}<template v-if="d.schedule"> · {{ text.describeSchedule(d.schedule) }}</template>
            </span>
          </p>
        </div>
      </div>
    </template>
  </div>
</template>
