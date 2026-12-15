<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import type { AttendanceRecordDto, AttendanceStatus, Paginated } from '@bodamanager/shared';

/**
 * One rider's attendance as a compact month calendar. Colour alone marks the status
 * (owner's choice); each day's full status is still in its aria-label and the legend.
 */
const props = defineProps<{ riderId: string; restDays?: number[]; employedOn?: string | null }>();

const api = useApi();
const auth = useAuthStore();
const f = useFormat();

const today = computed(() => todayInTz(auth.timezone));
const month = ref(today.value.slice(0, 7)); // YYYY-MM
const selected = ref<string | null>(null);

const monthStart = computed(() => `${month.value}-01`);
const monthEnd = computed(() => {
  const [y, m] = month.value.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
});
const monthLabel = computed(() => new Intl.DateTimeFormat('en-KE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${monthStart.value}T12:00:00Z`)));
const canGoNext = computed(() => month.value < today.value.slice(0, 7));
const canGoPrev = computed(() => !props.employedOn || month.value > props.employedOn.slice(0, 7));
function shift(n: number) {
  const [y, m] = month.value.split('-').map(Number) as [number, number];
  month.value = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  selected.value = null;
}

const query = useApiQuery(
  () => api.get<Paginated<AttendanceRecordDto> | AttendanceRecordDto[]>(`/org/riders/${props.riderId}/attendance`, { from: monthStart.value, to: monthEnd.value, pageSize: 100 }),
  { watch: [month, () => props.riderId] },
);
const byDate = computed(() => {
  const d = query.data.value;
  const list = Array.isArray(d) ? d : (d?.data ?? []);
  const map = new Map<string, AttendanceRecordDto>();
  for (const r of list) if (r.date >= monthStart.value && r.date <= monthEnd.value) map.set(r.date, r);
  return map;
});

type DayKind = 'recorded' | 'rest' | 'unmarked' | 'future' | 'before';
interface Day {
  date: string;
  day: number;
  kind: DayKind;
  status: AttendanceStatus | null;
  record: AttendanceRecordDto | null;
}

const weekdayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const days = computed<Day[]>(() => {
  const out: Day[] = [];
  const last = Number(monthEnd.value.slice(8));
  for (let i = 1; i <= last; i++) {
    const date = `${month.value}-${String(i).padStart(2, '0')}`;
    const record = byDate.value.get(date) ?? null;
    let kind: DayKind = 'unmarked';
    if (record) kind = 'recorded';
    else if (props.employedOn && date < props.employedOn) kind = 'before';
    else if (date > today.value) kind = 'future';
    else if (props.restDays?.includes(weekdayOf(date))) kind = 'rest';
    out.push({ date, day: i, kind, status: record?.status ?? (kind === 'rest' ? 'REST_DAY' : null), record });
  }
  return out;
});
/** Blank cells so the 1st lands under its weekday (Monday-first week). */
const leading = computed(() => (weekdayOf(monthStart.value) + 6) % 7);
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Solid fills so statuses stay distinct without icons, in light and dark mode. */
const FILL: Record<AttendanceStatus, string> = {
  PRESENT: 'bg-success text-white dark:text-[#0f120c]',
  ABSENT: 'bg-danger text-white dark:text-[#0f120c]',
  APPROVED_LEAVE: 'bg-warning text-white dark:text-[#0f120c]',
  SICK_OFF: 'bg-info text-white dark:text-[#0f120c]',
  REST_DAY: 'bg-line text-ink-muted',
  SUSPENDED: 'bg-ink text-surface',
};
const LEGEND: Array<{ status: AttendanceStatus; label: string }> = [
  { status: 'PRESENT', label: 'Present' },
  { status: 'ABSENT', label: 'Absent' },
  { status: 'APPROVED_LEAVE', label: 'Leave' },
  { status: 'SICK_OFF', label: 'Sick-off' },
  { status: 'REST_DAY', label: 'Rest' },
  { status: 'SUSPENDED', label: 'Suspended' },
];
const LABEL = Object.fromEntries(LEGEND.map((l) => [l.status, l.label])) as Record<AttendanceStatus, string>;

function cellClass(d: Day) {
  if (d.status) return FILL[d.status];
  if (d.kind === 'unmarked') return 'border border-dashed border-ink-faint/60 text-ink-muted';
  return 'text-ink-faint/50';
}

const counts = computed(() => {
  const c: Record<AttendanceStatus | 'UNMARKED', number> = { PRESENT: 0, ABSENT: 0, APPROVED_LEAVE: 0, SICK_OFF: 0, REST_DAY: 0, SUSPENDED: 0, UNMARKED: 0 };
  for (const d of days.value) {
    if (d.status) c[d.status]++;
    else if (d.kind === 'unmarked') c.UNMARKED++;
  }
  return c;
});
const rate = computed(() => {
  const worked = counts.value.PRESENT + counts.value.ABSENT;
  return worked ? counts.value.PRESENT / worked : null;
});

const selectedDay = computed(() => days.value.find((d) => d.date === selected.value) ?? null);
const SOURCE_LABEL: Record<string, string> = { MANUAL: 'Marked on the register', LEAVE: 'From approved leave', SICK_OFF: 'From approved sick-off', SYSTEM: 'Filled in automatically' };
function pick(d: Day) {
  if (d.kind === 'future' || d.kind === 'before') return;
  selected.value = selected.value === d.date ? null : d.date;
}
function dayLabel(d: Day) {
  const what = d.status ? LABEL[d.status] : d.kind === 'unmarked' ? 'Not marked' : d.kind === 'future' ? 'Upcoming' : 'Before start date';
  return `${f.date(d.date, 'long')}: ${what}`;
}
</script>

<template>
  <div class="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-8">
    <!-- Calendar -->
    <div class="mx-auto w-full max-w-[20rem] shrink-0 lg:mx-0">
      <div class="mb-3 flex items-center justify-between gap-2">
        <button type="button" class="flex size-10 items-center justify-center rounded-full text-ink-muted transition hover:bg-field hover:text-ink disabled:opacity-30" :disabled="!canGoPrev" aria-label="Previous month" @click="shift(-1)">
          <ChevronLeft :size="18" />
        </button>
        <button
          type="button"
          class="rounded-full px-3 py-1.5 text-body font-bold text-ink transition hover:bg-field disabled:hover:bg-transparent"
          :disabled="month === today.slice(0, 7)"
          :title="month === today.slice(0, 7) ? undefined : 'Back to this month'"
          @click="(month = today.slice(0, 7)), (selected = null)"
        >
          {{ monthLabel }}
        </button>
        <button type="button" class="flex size-10 items-center justify-center rounded-full text-ink-muted transition hover:bg-field hover:text-ink disabled:opacity-30" :disabled="!canGoNext" aria-label="Next month" @click="shift(1)">
          <ChevronRight :size="18" />
        </button>
      </div>

      <div :class="['transition-opacity', query.pending.value ? 'opacity-50' : '']" :aria-busy="query.pending.value || undefined">
        <div class="mb-1 grid grid-cols-7 gap-1" aria-hidden="true">
          <span v-for="(w, i) in WEEKDAYS" :key="i" class="text-center text-[11px] font-semibold text-ink-faint">{{ w }}</span>
        </div>
        <div class="grid grid-cols-7 gap-1" role="grid" :aria-label="`Attendance, ${monthLabel}`">
          <span v-for="i in leading" :key="`b${i}`" aria-hidden="true" />
          <button
            v-for="d in days"
            :key="d.date"
            type="button"
            role="gridcell"
            :aria-label="dayLabel(d)"
            :aria-selected="selected === d.date"
            :disabled="d.kind === 'future' || d.kind === 'before'"
            :class="[
              'bm-tabular flex h-9 items-center justify-center rounded-[8px] text-small font-semibold transition disabled:cursor-default',
              cellClass(d),
              d.date === today ? 'ring-2 ring-brand-400 ring-offset-2 ring-offset-surface' : '',
              selected === d.date ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : 'hover:brightness-110',
            ]"
            @click="pick(d)"
          >
            {{ d.day }}
          </button>
        </div>
      </div>
    </div>

    <!-- Summary, legend, selected day -->
    <div class="flex min-w-0 flex-1 flex-col gap-4 lg:max-w-sm">
      <div>
        <p class="text-small text-ink-muted">Attendance on working days</p>
        <p class="text-h2 font-bold text-ink">{{ rate === null ? '—' : f.percent(rate) }}</p>
      </div>

      <ul class="grid grid-cols-2 gap-x-4 gap-y-2 text-small sm:grid-cols-3 lg:grid-cols-2">
        <li v-for="l in LEGEND" :key="l.status" class="flex items-center gap-2">
          <span :class="['size-3.5 shrink-0 rounded-[4px]', FILL[l.status]]" aria-hidden="true" />
          <span class="flex-1 truncate text-ink-muted">{{ l.label }}</span>
          <span class="bm-tabular font-bold text-ink">{{ counts[l.status] }}</span>
        </li>
        <li class="flex items-center gap-2">
          <span class="size-3.5 shrink-0 rounded-[4px] border border-dashed border-ink-faint/60" aria-hidden="true" />
          <span class="flex-1 truncate text-ink-muted">Not marked</span>
          <span class="bm-tabular font-bold text-ink">{{ counts.UNMARKED }}</span>
        </li>
      </ul>

      <div v-if="selectedDay" class="rounded-control border border-line bg-canvas px-4 py-3" aria-live="polite">
        <div class="flex items-center gap-2">
          <span :class="['size-3.5 shrink-0 rounded-[4px]', selectedDay.status ? FILL[selectedDay.status] : 'border border-dashed border-ink-faint/60']" aria-hidden="true" />
          <p class="min-w-0 flex-1 truncate text-body font-semibold text-ink">{{ f.date(selectedDay.date, 'long') }}</p>
        </div>
        <p class="mt-1 text-small text-ink-muted">
          {{ selectedDay.status ? LABEL[selectedDay.status] : 'Not marked' }}
          <template v-if="selectedDay.record"> · {{ SOURCE_LABEL[selectedDay.record.source] ?? 'Recorded' }}<template v-if="selectedDay.record.note"> · “{{ selectedDay.record.note }}”</template></template>
          <template v-else-if="selectedDay.kind === 'rest'"> · scheduled, nothing recorded</template>
        </p>
        <NuxtLink v-if="auth.can('attendance.write')" :to="`/attendance?date=${selectedDay.date}`" class="mt-2 inline-flex min-h-11 items-center text-small font-semibold text-brand-700 hover:underline sm:min-h-0 dark:text-brand-300">
          {{ selectedDay.record ? 'Change on the register' : 'Mark on the register' }} →
        </NuxtLink>
      </div>
      <p v-else class="text-small text-ink-faint">Tap a day for details.</p>
    </div>
  </div>
</template>
