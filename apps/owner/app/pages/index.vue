<script setup lang="ts">
import {
  ArrowRight,
  CalendarClock,
  Check,
  CircleCheck,
  Clock,
  FileText,
  MessageCircle,
  Phone,
  Thermometer,
  TriangleAlert,
  Wallet,
  Wrench,
  X,
} from 'lucide-vue-next';
import { toCents, type NotPaidItem, type OwnerDashboard, type PaymentListItem } from '@endeshapay/shared';

/**
 * Today: the three jobs an owner opens the app for, each done right here.
 * 1. Confirm money riders sent. 2. Chase who has not paid. 3. Answer day-off requests.
 * Charts and totals live in Reports.
 */
useHead({ title: 'Today' });

const api = useApi();
const auth = useAuthStore();
const f = useFormat();
const toast = useToast();
const { refresh: refreshCounts } = usePendingCounts();
const { isHidden } = useOwnerNav();

const { data, pending, error, refresh } = useApiQuery(() => api.get<OwnerDashboard>('/org/dashboard'));
// Show the last saved copy instantly while the fresh one loads.
if (!data.value) data.value = readOwnerCache<OwnerDashboard>('dashboard');
watch(pending, (p) => {
  if (!p && data.value) writeOwnerCache('dashboard', data.value);
});

const firstName = computed(() => auth.user?.fullName.split(' ')[0] ?? '');
const greeting = computed(() => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: auth.timezone }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
});

const today = computed(() => data.value?.today);
const progress = computed(() => {
  if (!today.value) return 0;
  const exp = toCents(today.value.expected);
  return exp > 0 ? Math.min(1, toCents(today.value.collected) / exp) : 0;
});

const toConfirm = computed(() => data.value?.pendingPayments ?? []);
const notPaid = computed(() => data.value?.notPaidToday ?? []);
const requests = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    ...d.pendingSickOffs.map((s) => ({ kind: 'sick-offs' as const, id: s.id, name: s.rider.fullName, what: 'Sick', when: `From ${f.date(s.startDate)}, back by ${f.date(s.expectedReturnDate)}`, note: s.description })),
    ...d.pendingLeave.map((l) => ({
      kind: 'leave' as const,
      id: l.id,
      name: l.rider.fullName,
      what: l.leaveType.name,
      when: `${f.date(l.startDate)}${l.endDate !== l.startDate ? ` to ${f.date(l.endDate)}` : ''} · ${l.days} ${l.days === 1 ? 'day' : 'days'}`,
      note: l.reason,
    })),
  ];
});
const attention = computed(() => {
  const d = data.value;
  if (!d) return [];
  return [
    ...(isHidden('maintenance') ? [] : d.maintenanceAlerts.map((m) => ({ key: `m${m.scheduleId}`, icon: Wrench, text: `${m.motorbike.registrationNumber}: ${m.title}${m.overdue ? " (overdue)" : ""}`, to: '/maintenance' }))),
    ...d.expiringDocuments.map((e) => ({
      key: `d${e.entityId}${e.label}`,
      icon: FileText,
      text: e.daysLeft <= 0 ? `${e.label} has expired` : `${e.label} expires in ${e.daysLeft} day${e.daysLeft === 1 ? '' : 's'}`,
      to: e.entityType === 'Rider' ? `/riders/${e.entityId}` : `/motorbikes/${e.entityId}`,
    })),
  ].slice(0, 5);
});

const onboarding = computed(() => {
  const o = data.value?.onboarding;
  if (!o) return null;
  const steps = [
    { done: o.hasMotorbike, label: 'Add a motorbike', to: '/motorbikes/new' },
    { done: o.hasRider && o.hasAssignment && o.hasSchedule, label: 'Add a rider, their bike and daily amount', to: '/riders/new' },
    { done: o.hasApprovedPayment, label: 'Confirm your first payment', to: '/payments' },
  ];
  return steps.every((s) => s.done) ? null : steps;
});

const METHOD: Record<string, string> = { MPESA: 'M-Pesa', CASH: 'Cash', BANK_TRANSFER: 'Bank', OTHER: 'Other' };

// ── Actions ──
const busy = ref<string | null>(null);
async function after() {
  await Promise.all([refresh(), refreshCounts()]);
}

async function confirmPayment(p: PaymentListItem) {
  busy.value = p.id;
  try {
    await api.post(`/org/payments/${p.id}/approve`, {});
    toast.success(`${f.money(p.amount)} confirmed`, `${p.rider.fullName} has been told.`);
    await after();
  } catch (e) {
    toast.error(errorMessage(e));
    await refresh();
  } finally {
    busy.value = null;
  }
}

const sayNo = ref<{ kind: 'payment' | 'leave' | 'sick-offs'; id: string; name: string } | null>(null);
const sayNoOpen = computed({ get: () => !!sayNo.value, set: (v) => { if (!v) sayNo.value = null; } });
async function confirmSayNo(reason?: string) {
  const t = sayNo.value;
  if (!t) return;
  busy.value = t.id;
  try {
    const path = t.kind === 'payment' ? `/org/payments/${t.id}/reject` : `/org/${t.kind}/${t.id}/reject`;
    await api.post(path, { reason });
    toast.info('Done', `${t.name} can see your reason.`);
    sayNo.value = null;
    await after();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busy.value = null;
  }
}

async function approveRequest(r: { kind: 'leave' | 'sick-offs'; id: string; name: string }) {
  busy.value = r.id;
  try {
    await api.post(`/org/${r.kind}/${r.id}/approve`, {});
    toast.success('Approved', `${r.name} has been told.`);
    await after();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    busy.value = null;
  }
}

const digits = (phone: string) => phone.replace(/\D/g, '');
function whatsapp(n: NotPaidItem) {
  const msg = `Habari ${n.riderName.split(' ')[0]}, today's ${f.money(n.left)} is due by ${f.time(n.dueAt)}. Please send it and tap "I've paid" in the app. Asante.`;
  return `https://wa.me/${digits(n.phone)}?text=${encodeURIComponent(msg)}`;
}
</script>

<template>
  <div class="mx-auto flex max-w-5xl flex-col gap-6">
    <BmCard v-if="error && !data">
      <BmEmptyState :icon="TriangleAlert" title="We couldn't load today" :description="error.message">
        <template #actions><BmButton variant="secondary" @click="refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>

    <!-- Today's money in one line -->
    <section class="bm-gradient relative overflow-hidden rounded-hero p-5 text-white shadow-card sm:p-7">
      <div class="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-white/5" aria-hidden="true" />
      <p class="relative text-small font-semibold text-white/70">{{ f.date(data?.date ?? new Date(), 'long') }} · {{ greeting }}{{ firstName ? `, ${firstName}` : '' }}</p>
      <div v-if="pending && !data" class="relative mt-3 h-12 w-56 animate-pulse rounded-badge bg-white/15" />
      <p v-else class="relative mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span class="text-figure-xl font-extrabold tracking-tight">{{ f.money(today?.collected ?? '0') }}</span>
        <span class="text-body-lg text-white/80">of {{ f.money(today?.expected ?? '0') }} collected today</span>
      </p>
      <div class="relative mt-4 max-w-md">
        <BmProgress :value="progress" tone="onDark" label="Share of today's money collected" />
      </div>
    </section>

    <!-- Setup -->
    <BmCard v-if="onboarding" title="Get set up" description="Three steps to your first confirmed payment.">
      <ol class="grid gap-2 sm:grid-cols-3">
        <li v-for="(s, i) in onboarding" :key="s.label">
          <NuxtLink
            :to="s.to"
            :class="['flex h-full items-start gap-3 rounded-control border p-3.5 transition', s.done ? 'border-transparent bg-brand-50 dark:bg-brand-950/50' : 'border-line hover:border-brand-300 hover:bg-hover']"
          >
            <CircleCheck v-if="s.done" :size="20" class="mt-0.5 shrink-0 text-brand-600" />
            <span v-else class="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-line text-[11px] font-bold text-ink-faint">{{ i + 1 }}</span>
            <span :class="['text-small font-semibold', s.done ? 'text-ink-muted line-through decoration-ink-faint' : 'text-ink']">{{ s.label }}</span>
          </NuxtLink>
        </li>
      </ol>
    </BmCard>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start [&>*]:min-w-0">
      <!-- 1. To confirm -->
      <section aria-labelledby="confirm-h" class="flex flex-col gap-3">
        <h2 id="confirm-h" class="flex items-center gap-2 px-1 text-h3 font-bold text-ink">
          <Wallet :size="20" class="text-brand-600" aria-hidden="true" /> To confirm
          <span v-if="toConfirm.length" class="rounded-full bg-warning-bg px-2 text-small font-bold text-warning">{{ toConfirm.length }}</span>
        </h2>
        <div v-if="pending && !data" class="bm-skeleton h-28 rounded-card" />
        <p v-else-if="!toConfirm.length" class="bm-card flex items-center gap-3 p-4 text-body text-ink-muted">
          <CircleCheck :size="20" class="shrink-0 text-success" aria-hidden="true" /> Nothing to confirm. You're up to date.
        </p>
        <article v-for="p in toConfirm.slice(0, 8)" :key="p.id" class="bm-card p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate font-bold text-ink">{{ p.rider.fullName }}</p>
              <p class="text-small text-ink-muted">
                {{ METHOD[p.method] ?? p.method }}<template v-if="p.transactionReference"> · <span class="font-mono font-semibold text-ink">{{ p.transactionReference }}</span></template>
                · sent {{ p.paidOn === data?.date ? 'today' : f.date(p.paidOn) }}
              </p>
            </div>
            <p class="shrink-0 text-h2 font-extrabold text-ink">{{ f.money(p.amount) }}</p>
          </div>
          <p v-if="p.duplicateReference" class="mt-2 flex items-center gap-1.5 rounded-control bg-warning-bg px-3 py-2 text-small font-semibold text-warning">
            <TriangleAlert :size="16" aria-hidden="true" /> This M-Pesa code was used on another payment. Check before you confirm.
          </p>
          <p v-if="p.note" class="mt-2 text-small text-ink-muted">“{{ p.note }}”</p>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <BmButton variant="secondary" :icon="X" :disabled="busy === p.id" @click="sayNo = { kind: 'payment', id: p.id, name: p.rider.fullName }">Say no</BmButton>
            <BmButton :icon="Check" :loading="busy === p.id" @click="confirmPayment(p)">Confirm</BmButton>
          </div>
        </article>
        <NuxtLink v-if="toConfirm.length > 8" to="/payments" class="px-1 text-body font-bold text-brand-700 dark:text-brand-300">
          See all {{ toConfirm.length }} <ArrowRight :size="16" class="inline" aria-hidden="true" />
        </NuxtLink>
      </section>

      <div class="flex flex-col gap-6">
        <!-- 2. Not paid yet -->
        <section aria-labelledby="notpaid-h" class="flex flex-col gap-3">
          <h2 id="notpaid-h" class="flex items-center gap-2 px-1 text-h3 font-bold text-ink">
            <Clock :size="20" class="text-brand-600" aria-hidden="true" /> Not paid yet
            <span v-if="notPaid.length" class="rounded-full bg-field px-2 text-small font-bold text-ink-muted">{{ notPaid.length }}</span>
          </h2>
          <div v-if="pending && !data" class="bm-skeleton h-20 rounded-card" />
          <p v-else-if="!notPaid.length" class="bm-card flex items-center gap-3 p-4 text-body text-ink-muted">
            <CircleCheck :size="20" class="shrink-0 text-success" aria-hidden="true" />
            {{ toCents(today?.expected ?? '0') > 0 ? 'Everyone has paid today.' : 'Nobody has money due today.' }}
          </p>
          <ul v-else class="bm-card divide-y divide-line">
            <li v-for="n in notPaid" :key="n.riderId" class="flex items-center gap-3 p-3 pl-4">
              <NuxtLink :to="`/riders/${n.riderId}`" class="min-w-0 flex-1">
                <span class="block truncate font-bold text-ink">{{ n.riderName }}</span>
                <span class="block text-small text-ink-muted">
                  {{ f.money(n.left) }} left<template v-if="toCents(n.pending) > 0"> · {{ f.money(n.pending) }} to confirm</template><template v-if="n.motorbike"> · {{ n.motorbike }}</template>
                </span>
              </NuxtLink>
              <a :href="`tel:${n.phone}`" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-field text-ink hover:bg-hover" :aria-label="`Call ${n.riderName}`">
                <Phone :size="18" aria-hidden="true" />
              </a>
              <a :href="whatsapp(n)" target="_blank" rel="noopener" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#25d366]/15 text-[#128c4a] hover:bg-[#25d366]/25" :aria-label="`WhatsApp ${n.riderName}`">
                <MessageCircle :size="18" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </section>

        <!-- 3. Requests -->
        <section aria-labelledby="req-h" class="flex flex-col gap-3">
          <h2 id="req-h" class="flex items-center gap-2 px-1 text-h3 font-bold text-ink">
            <CalendarClock :size="20" class="text-brand-600" aria-hidden="true" /> Days off to answer
            <span v-if="requests.length" class="rounded-full bg-warning-bg px-2 text-small font-bold text-warning">{{ requests.length }}</span>
          </h2>
          <p v-if="data && !requests.length" class="bm-card flex items-center gap-3 p-4 text-body text-ink-muted">
            <CircleCheck :size="20" class="shrink-0 text-success" aria-hidden="true" /> No requests waiting.
          </p>
          <article v-for="r in requests" :key="r.id" class="bm-card p-4">
            <p class="flex items-center gap-2 font-bold text-ink">
              <Thermometer v-if="r.kind === 'sick-offs'" :size="18" class="text-info" aria-hidden="true" />
              {{ r.name }} · <span class="font-semibold text-ink-muted">{{ r.what }}</span>
            </p>
            <p class="text-small text-ink-muted">{{ r.when }}</p>
            <p v-if="r.note" class="mt-1 line-clamp-2 text-small text-ink">{{ r.note }}</p>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <BmButton variant="secondary" :icon="X" :disabled="busy === r.id" @click="sayNo = { kind: r.kind, id: r.id, name: r.name }">No</BmButton>
              <BmButton :icon="Check" :loading="busy === r.id" @click="approveRequest(r)">Yes</BmButton>
            </div>
          </article>
        </section>

        <!-- Quiet reminders -->
        <section v-if="attention.length" aria-label="Coming up" class="bm-card divide-y divide-line">
          <NuxtLink v-for="a in attention" :key="a.key" :to="a.to" class="flex items-center gap-3 px-4 py-3 text-small hover:bg-hover">
            <component :is="a.icon" :size="18" class="shrink-0 text-warning" aria-hidden="true" />
            <span class="flex-1 text-ink">{{ a.text }}</span>
            <ArrowRight :size="16" class="text-ink-faint" aria-hidden="true" />
          </NuxtLink>
        </section>

        <!-- Wraps instead of running off narrow phones when text is enlarged. -->
        <BmButton variant="ghost" to="/reports" :icon-right="ArrowRight" class="h-auto! min-h-11 max-w-full self-start py-2 text-left whitespace-normal!">Charts and totals in Reports</BmButton>
      </div>
    </div>

    <BmConfirmDialog
      v-model:open="sayNoOpen"
      :title="sayNo?.kind === 'payment' ? 'Say no to this payment?' : 'Say no to this request?'"
      :message="sayNo ? `${sayNo.name} will see your reason in the rider app.` : undefined"
      confirm-label="Say no"
      tone="danger"
      require-reason
      reason-label="Reason for the rider"
      :reason-placeholder="sayNo?.kind === 'payment' ? 'e.g. Not received on M-Pesa' : 'e.g. Too many riders off that day'"
      :loading="!!busy"
      @confirm="confirmSayNo"
    />
  </div>
</template>
