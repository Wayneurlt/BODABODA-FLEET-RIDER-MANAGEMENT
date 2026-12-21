<script setup lang="ts">
import { AlertCircle, Bike, CalendarClock, CheckCircle2, Clock3, Megaphone, PartyPopper, ReceiptText } from 'lucide-vue-next';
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

const todayProgress = computed(() => {
  const t = d.value?.today;
  if (!t) return { approved: 0, pending: 0 };
  const due = cents(t.due);
  if (due <= 0) return { approved: 0, pending: 0 };
  const approved = Math.min(1, cents(t.approved) / due);
  const pending = Math.min(1 - approved, cents(t.pending) / due);
  return { approved, pending };
});

const balance = computed(() => {
  const net = cents(d.value?.net);
  if (net > 0) return { kind: 'owe' as const, label: 'You owe', amount: d.value!.net };
  if (net < 0) return { kind: 'credit' as const, label: 'You have credit', amount: fromCents(-net) };
  return { kind: 'clear' as const, label: 'All clear', amount: '0' };
});

const todayLeft = computed(() => {
  const t = d.value?.today;
  if (!t) return 0;
  return Math.max(0, cents(t.due) - cents(t.approved) - cents(t.pending));
});

const activityIcon = { payment: ReceiptText, leave: CalendarClock, sickoff: AlertCircle, announcement: Megaphone } as const;
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- First load -->
    <template v-if="!d && loading">
      <BmSkeleton class="h-44 rounded-card" />
      <BmSkeleton class="h-24 rounded-card" />
      <BmSkeleton class="h-20 rounded-card" />
    </template>

    <div v-else-if="!d && error" class="rounded-card border border-line bg-surface p-6 text-center">
      <AlertCircle class="mx-auto size-8 text-danger" aria-hidden="true" />
      <p class="mt-2 text-body-lg font-semibold">We couldn't load your summary</p>
      <p class="mt-1 text-body text-ink-muted">{{ error }}</p>
      <BmButton class="mt-4" variant="secondary" size="lg" @click="refresh">Try again</BmButton>
    </div>

    <template v-else-if="d">
      <p v-if="!d.rider.canAct" role="status" class="rounded-card bg-neutral-bg px-4 py-3 text-body text-neutral">
        Your account can only view history right now. Talk to your boss if this is a mistake.
      </p>

      <!-- Laptop greeting (phones show it in RiderHeader) -->
      <div class="hidden lg:block">
        <h1 class="text-h1 font-extrabold tracking-tight">Habari, {{ text.firstName(d.rider.fullName) }}</h1>
        <p class="mt-0.5 text-body text-ink-muted">{{ d.organization.name }}</p>
      </div>

      <!-- Phones: one column in this order. Laptops: money on the left, news on the right. -->
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6 [&>*]:min-w-0">
      <div class="flex flex-col gap-4 lg:col-span-7">
      <RiderLocationCard compact />
      <!-- Today -->
      <section aria-labelledby="today-h" class="rider-night rounded-[28px] p-5 shadow-[0_12px_32px_rgb(20_26_46/0.28)]">
        <div class="flex items-center justify-between">
          <h2 id="today-h" class="text-body font-semibold text-white/70">Today's target</h2>
          <span class="rounded-full bg-white/10 px-2.5 py-0.5 text-small text-white/80">{{ fmt.date(d.today.date) }}</span>
        </div>

        <template v-if="d.today.isRestDay">
          <div class="mt-3 flex items-center gap-3">
            <PartyPopper class="size-8 text-brand-400" aria-hidden="true" />
            <div>
              <p class="text-h2 font-bold">Rest day</p>
              <p class="text-body text-white/70">No target today. Enjoy your day off.</p>
            </div>
          </div>
        </template>
        <template v-else-if="!d.schedule">
          <p class="mt-3 text-body-lg text-white/75">Your boss has not set your daily target yet.</p>
        </template>
        <template v-else>
          <p class="mt-1 text-figure-xl font-extrabold tracking-tight text-white">{{ fmt.money(d.today.due) }}</p>

          <div
            class="mt-4 flex h-3 overflow-hidden rounded-full bg-white/12"
            role="img"
            :aria-label="`Confirmed ${fmt.money(d.today.approved)}, waiting ${fmt.money(d.today.pending)}, of ${fmt.money(d.today.due)}`"
          >
            <span class="h-full bg-[#5fd08a] transition-all" :style="{ width: `${todayProgress.approved * 100}%` }" />
            <span
              v-if="todayProgress.pending > 0"
              class="h-full bg-[repeating-linear-gradient(45deg,#f2c35b_0_6px,#fbe7b0_6px_12px)] transition-all"
              :class="todayProgress.approved > 0 ? 'ml-0.5' : ''"
              :style="{ width: `${todayProgress.pending * 100}%` }"
            />
          </div>

          <dl class="mt-4 grid grid-cols-2 gap-3">
            <div class="rounded-control bg-white/8 px-3 py-2.5 ring-1 ring-white/10">
              <dt class="flex items-center gap-1.5 text-small font-semibold text-[#7fe0a3]">
                <CheckCircle2 class="size-4" aria-hidden="true" /> Confirmed
              </dt>
              <dd class="mt-0.5 text-h3 font-bold text-white">{{ fmt.money(d.today.approved) }}</dd>
            </div>
            <div class="rounded-control bg-white/8 px-3 py-2.5 ring-1 ring-white/10">
              <dt class="flex items-center gap-1.5 text-small font-semibold text-[#f7c66a]">
                <Clock3 class="size-4" aria-hidden="true" /> Waiting
              </dt>
              <dd class="mt-0.5 text-h3 font-bold text-white">{{ fmt.money(d.today.pending) }}</dd>
            </div>
          </dl>
          <p v-if="todayLeft > 0" class="mt-3 text-body text-white/75">
            {{ fmt.money(fromCents(todayLeft)) }} still to send today.
          </p>
          <p v-else-if="d.today.status === 'SETTLED'" class="mt-3 flex items-center gap-1.5 text-body font-semibold text-[#7fe0a3]">
            <CheckCircle2 class="size-4" aria-hidden="true" /> Today's target is confirmed. Well done!
          </p>
        </template>
      </section>

      <!-- Balance -->
      <section
        aria-label="Balance"
        class="flex items-center gap-4 rounded-card p-5"
        :class="{
          'bg-danger-bg': balance.kind === 'owe',
          'bg-brand-100': balance.kind === 'credit',
          'border border-line bg-surface': balance.kind === 'clear',
        }"
      >
        <div class="min-w-0 flex-1">
          <p class="text-body font-semibold" :class="balance.kind === 'owe' ? 'text-danger' : 'text-brand-700'">{{ balance.label }}</p>
          <p class="text-figure font-extrabold tracking-tight">{{ balance.kind === 'clear' ? 'Nothing owed' : fmt.money(balance.amount) }}</p>
          <p v-if="balance.kind === 'owe' && cents(d.today.pending) > 0" class="text-small text-ink-muted">
            Not counting {{ fmt.money(d.today.pending) }} waiting for confirmation.
          </p>
        </div>
        <BmButton v-if="d.rider.canAct" to="/pay" variant="primary" size="lg">I've paid</BmButton>
      </section>

      <!-- Deadline & bike -->
      <div class="grid grid-cols-2 gap-3">
        <div class="rounded-card border border-line bg-surface p-4">
          <CalendarClock class="size-5 text-brand-600" aria-hidden="true" />
          <p class="mt-2 text-small text-ink-muted">Next deadline</p>
          <p class="text-body-lg font-bold leading-tight">{{ d.nextDeadline ? fmt.dateTime(d.nextDeadline) : 'None' }}</p>
        </div>
        <div class="rounded-card border border-line bg-surface p-4">
          <Bike class="size-5 text-brand-600" aria-hidden="true" />
          <p class="mt-2 text-small text-ink-muted">Your bike</p>
          <p class="text-body-lg font-bold leading-tight">{{ d.motorbike?.registrationNumber ?? 'Not assigned' }}</p>
          <p v-if="d.motorbike" class="truncate text-small text-ink-faint">{{ d.motorbike.make }} {{ d.motorbike.model }}</p>
        </div>
      </div>

      <p v-if="d.schedule" class="px-1 text-small text-ink-muted">
        Your terms: {{ text.describeSchedule(d.schedule) }}
      </p>

      <!-- Pending -->
      <section v-if="d.pendingDeclarations.length" aria-labelledby="pending-h" class="flex flex-col gap-2">
        <h2 id="pending-h" class="px-1 text-h3 font-bold">Waiting for boss to confirm</h2>
        <RiderPendingCard v-for="p in d.pendingDeclarations" :key="p.id" :payment="p" />
      </section>

      </div>

      <div class="flex flex-col gap-4 lg:col-span-5">
      <!-- Announcement -->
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

      <!-- Activity -->
      <section aria-labelledby="activity-h" class="rounded-card border border-line bg-surface">
        <h2 id="activity-h" class="px-4 pb-1 pt-4 text-h3 font-bold">Recent activity</h2>
        <p v-if="!d.recentActivity.length" class="px-4 pb-4 text-body text-ink-muted">Nothing yet. Your payments and requests will show here.</p>
        <ul v-else class="divide-y divide-line">
          <li v-for="a in d.recentActivity" :key="a.id" class="flex items-center gap-3 px-4 py-3">
            <component :is="activityIcon[a.kind]" class="size-5 shrink-0 text-ink-faint" aria-hidden="true" />
            <div class="min-w-0 flex-1">
              <p class="line-clamp-2 text-body font-semibold leading-snug">{{ a.title }}</p>
              <p class="text-small text-ink-faint">{{ fmt.relative(a.at) }}</p>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-1">
              <span v-if="a.amount" class="text-body font-bold">{{ fmt.money(a.amount) }}</span>
              <BmStatusBadge v-if="a.kind !== 'announcement'" :kind="a.kind" :status="a.status" audience="rider" size="sm" />
            </div>
          </li>
        </ul>
      </section>
      </div>
      </div>
    </template>
  </div>
</template>
