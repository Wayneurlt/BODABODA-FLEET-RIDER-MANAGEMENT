<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Check, ChevronLeft, ChevronRight, Clock3, X } from 'lucide-vue-next';
import type { PaymentCalendar, PaymentCalendarDay } from '@endeshapay/shared';
import { ApiError } from '../utils/api-error';

/**
 * A month of targets, one square per day, filled from the bottom by the share the boss confirmed.
 * Never colour alone: every day also carries a symbol or a percentage and a full spoken label.
 *   endpoint  /me/calendar (Rider app) or /org/riders/:id/calendar (Owner app)
 *   audience  wording: the rider reads "you", the owner reads the rider's first name
 */
const props = withDefaults(defineProps<{ endpoint: string; audience?: 'rider' | 'owner'; riderName?: string }>(), { audience: 'rider' });

const api = useApi();
const f = useFormat();
const data = ref<PaymentCalendar | null>(null);
const month = ref<string | null>(null);
const loading = ref(false);
const error = ref('');
const selected = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api.get<PaymentCalendar>(props.endpoint, month.value ? { month: month.value } : {});
    month.value = data.value.month;
    if (!selected.value || !selected.value.startsWith(data.value.month)) {
      selected.value = data.value.days.find((d) => d.isToday)?.date ?? null;
    }
  } catch (e) {
    error.value = ApiError.from(e).message;
  } finally {
    loading.value = false;
  }
}
watch(() => props.endpoint, () => { month.value = null; void load(); }, { immediate: true });

function shift(by: number) {
  if (!month.value) return;
  const [y, m] = month.value.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  month.value = d.toISOString().slice(0, 7);
  selected.value = null;
  void load();
}
const thisMonth = computed(() => data.value?.today.slice(0, 7));
const canGoNext = computed(() => !!month.value && !!thisMonth.value && month.value < thisMonth.value);
const title = computed(() => (month.value ? new Intl.DateTimeFormat('en-KE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month.value}-01T00:00:00Z`)) : ''));

/** Monday-first grid: blanks before the 1st. */
const lead = computed(() => {
  const first = data.value?.days[0]?.date;
  if (!first) return 0;
  return (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
});
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const WEEK_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const who = computed(() => (props.audience === 'rider' ? 'You' : (props.riderName?.split(' ')[0] ?? 'Rider')));
function sentence(d: PaymentCalendarDay): string {
  const waiting = d.state !== 'pending' && Number(d.pending) > 0 ? ` ${f.money(d.pending)} waiting for the boss.` : '';
  return base(d) + waiting;
}
function base(d: PaymentCalendarDay): string {
  const left = Math.max(0, Number(d.due) - Number(d.paid));
  switch (d.state) {
    case 'paid':
      return `Paid in full: ${f.money(d.paid)} confirmed.`;
    case 'partial':
      return `Partly paid: ${f.money(d.paid)} of ${f.money(d.due)} confirmed (${d.percent}%). ${f.money(left)} left.`;
    case 'pending':
      return `${who.value} sent ${f.money(d.pending)}. Waiting for the boss to confirm.`;
    case 'missed':
      return `Not paid: ${f.money(d.due)} was due.`;
    case 'due':
      return `${f.money(d.due)} due today.`;
    case 'off':
      return d.offReason === 'rest' ? 'Rest day. Nothing to pay.' : `Day off, nothing to pay${d.waivedReason ? ` (${d.waivedReason})` : ''}.`;
    case 'upcoming':
      return `${f.money(d.due)} will be due.`;
    default:
      return 'No target on this day.';
  }
}
function label(d: PaymentCalendarDay) {
  return `${f.date(d.date, 'long')}. ${sentence(d)}${d.isToday ? ' Today.' : ''}`;
}
const pick = computed(() => data.value?.days.find((d) => d.date === selected.value) ?? null);

/** Square styles. Fills use the state colour; the ring tells the rest. */
function cell(d: PaymentCalendarDay) {
  return {
    paid: 'ring-1 ring-success/40 text-surface',
    partial: 'ring-1 ring-warning/50 text-ink',
    pending: 'border-2 border-dashed border-info/70 bg-surface text-ink',
    missed: 'ring-2 ring-danger/70 bg-danger-bg text-danger',
    due: 'ring-2 ring-brand-500 bg-surface text-ink',
    off: 'bg-neutral-bg text-ink-muted',
    upcoming: 'ring-1 ring-line bg-surface text-ink-muted',
    none: 'text-ink-faint',
  }[d.state];
}
const legend = [
  { key: 'paid', label: 'Paid', swatch: 'bg-success' },
  { key: 'partial', label: 'Part paid', swatch: 'bg-gradient-to-t from-warning from-50% to-surface to-50% ring-1 ring-warning/50' },
  { key: 'pending', label: 'Waiting', swatch: 'border-2 border-dashed border-info/70 bg-surface' },
  { key: 'missed', label: 'Not paid', swatch: 'bg-danger-bg ring-2 ring-danger/70' },
  { key: 'off', label: 'Off', swatch: 'bg-neutral-bg' },
];
const s = computed(() => data.value?.summary);
const collectedPct = computed(() => (s.value && Number(s.value.expected) > 0 ? Math.min(100, Math.round((Number(s.value.collected) * 100) / Number(s.value.expected))) : 0));
</script>

<template>
  <section class="rounded-card border border-line bg-surface p-3 sm:p-5" aria-labelledby="cal-title">
    <header class="flex items-center justify-between gap-2">
      <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-hover disabled:opacity-40" :disabled="loading" aria-label="Previous month" @click="shift(-1)">
        <ChevronLeft :size="22" />
      </button>
      <h2 id="cal-title" class="text-h3 font-bold text-ink" aria-live="polite">{{ title || 'Payment calendar' }}</h2>
      <button type="button" class="flex size-11 items-center justify-center rounded-full hover:bg-hover disabled:opacity-40" :disabled="loading || !canGoNext" aria-label="Next month" @click="shift(1)">
        <ChevronRight :size="22" />
      </button>
    </header>

    <p v-if="error" role="alert" class="mt-3 text-center text-body text-danger">
      {{ error }} <button type="button" class="min-h-11 font-bold underline" @click="load">Try again</button>
    </p>
    <p v-else-if="data && !data.hasTarget" class="mt-3 rounded-control bg-canvas p-4 text-center text-body text-ink-muted">
      {{ audience === 'rider' ? 'Your boss has not set your daily amount yet. Your calendar starts when they do.' : 'No target set yet. Set one to start the calendar.' }}
    </p>

    <template v-else>
      <!-- Month summary -->
      <div v-if="s" class="mt-2 flex flex-col gap-2 px-1">
        <div class="flex items-baseline justify-between gap-2 text-small">
          <span class="font-semibold text-ink">{{ f.money(s.collected) }} <span class="font-normal text-ink-muted">of {{ f.money(s.expected) }}</span></span>
          <span class="text-ink-muted">{{ collectedPct }}% this month</span>
        </div>
        <div class="h-2 overflow-hidden rounded-full bg-field" role="progressbar" :aria-valuenow="collectedPct" aria-valuemin="0" aria-valuemax="100" aria-label="Share of this month's targets paid">
          <div class="h-full rounded-full bg-success transition-[width]" :style="{ width: `${collectedPct}%` }" />
        </div>
        <p class="text-small text-ink-muted">
          <span class="font-semibold text-success">{{ s.daysPaid }} paid</span> ·
          <span class="font-semibold text-warning">{{ s.daysPartial }} part paid</span> ·
          <span class="font-semibold text-danger">{{ s.daysMissed }} not paid</span>
          <template v-if="Number(s.pending) > 0"> · {{ f.money(s.pending) }} waiting</template>
        </p>
      </div>

      <!-- Grid -->
      <div class="mt-3 grid grid-cols-7 gap-1 text-center sm:gap-1.5" :class="loading && 'opacity-60'">
        <span v-for="(w, i) in WEEK" :key="i" class="pb-1 text-caption font-semibold text-ink-faint" :title="WEEK_LONG[i]" aria-hidden="true">{{ w }}</span>
        <span v-for="i in lead" :key="`b${i}`" aria-hidden="true" />
        <template v-if="data">
          <button
            v-for="d in data.days"
            :key="d.date"
            type="button"
            class="relative flex aspect-square w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-[10px] text-small font-bold outline-offset-2 transition focus-visible:outline-2 focus-visible:outline-brand-500"
            :class="[cell(d), selected === d.date && 'outline-2 outline-ink outline']"
            :aria-label="label(d)"
            :aria-pressed="selected === d.date"
            @click="selected = d.date"
          >
            <!-- the fill: whole for paid, the percentage for partly paid -->
            <span v-if="d.state === 'paid'" class="absolute inset-0 bg-success" aria-hidden="true" />
            <span v-else-if="d.state === 'partial'" class="absolute inset-x-0 bottom-0 bg-warning/45" :style="{ height: `${Math.max(d.percent, 8)}%` }" aria-hidden="true" />
            <span class="relative leading-none" :class="d.isToday && 'underline decoration-2 underline-offset-2'">{{ Number(d.date.slice(8)) }}</span>
            <span class="relative mt-0.5 h-3 text-[10px] font-extrabold leading-3" aria-hidden="true">
              <Check v-if="d.state === 'paid'" :size="12" :stroke-width="3" />
              <template v-else-if="d.state === 'partial'">{{ d.percent }}%</template>
              <Clock3 v-else-if="d.state === 'pending'" :size="11" class="text-info" />
              <X v-else-if="d.state === 'missed'" :size="12" :stroke-width="3" />
              <template v-else-if="d.state === 'off'">off</template>
            </span>
          </button>
        </template>
      </div>

      <!-- Legend -->
      <ul class="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1.5 text-caption text-ink-muted" aria-label="What the colours mean">
        <li v-for="l in legend" :key="l.key" class="inline-flex items-center gap-1.5">
          <span class="inline-block size-3.5 rounded-[4px]" :class="l.swatch" aria-hidden="true" />{{ l.label }}
        </li>
      </ul>

      <!-- Selected day -->
      <div v-if="pick" class="mt-3 rounded-control bg-canvas px-4 py-3" aria-live="polite">
        <p class="text-small font-semibold text-ink-muted">{{ f.date(pick.date, 'long') }}<template v-if="pick.isToday"> · Today</template></p>
        <p class="mt-0.5 text-body font-semibold text-ink">{{ sentence(pick) }}</p>
        <div v-if="pick.state === 'partial'" class="mt-2 h-2 overflow-hidden rounded-full bg-field">
          <div class="h-full rounded-full bg-warning" :style="{ width: `${pick.percent}%` }" />
        </div>
        <slot name="day" :day="pick" />
      </div>
    </template>
  </section>
</template>
