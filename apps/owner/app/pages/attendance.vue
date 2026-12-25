<script setup lang="ts">
import { CalendarCheck, CheckCheck, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, HeartPulse, CirclePause, TriangleAlert, Users } from 'lucide-vue-next';
import type { AttendanceRegister, AttendanceRegisterRow, AttendanceStatus } from '@endeshapay/shared';

useHead({ title: 'Attendance' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();

const today = todayInTz(auth.timezone);
const date = ref(typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) && route.query.date <= today ? route.query.date : today);

const register = useApiQuery(() => api.get<AttendanceRegister>('/org/attendance', { date: date.value }), { watch: [date] });

/** Local edits: riderId → chosen status. Baseline is the stored status, else the system suggestion. */
const local = reactive<Record<string, AttendanceStatus | null>>({});
const notes = reactive<Record<string, string>>({});
const baseline = (r: AttendanceRegisterRow) => r.status ?? r.suggested ?? null;

watch(
  () => register.data.value,
  (reg) => {
    for (const k of Object.keys(local)) delete local[k];
    for (const k of Object.keys(notes)) delete notes[k];
    for (const r of reg?.rows ?? []) {
      local[r.rider.id] = baseline(r);
      notes[r.rider.id] = r.note ?? '';
    }
  },
  { immediate: true },
);

const rows = computed(() => register.data.value?.rows ?? []);
const dirtyRows = computed(() => rows.value.filter((r) => !!local[r.rider.id] && (local[r.rider.id] !== baseline(r) || (notes[r.rider.id] ?? '') !== (r.note ?? ''))));
const dirtyCount = computed(() => dirtyRows.value.length);
const unmarked = computed(() => rows.value.filter((r) => !local[r.rider.id]));

// ── Filters ─────────────────────────────────────────────
type View = 'all' | 'unmarked' | 'absent';
const view = ref<View>('all');
const q = ref('');
const visible = computed(() => {
  const needle = q.value.trim().toLowerCase();
  return rows.value.filter((r) => {
    if (needle && !`${r.rider.fullName} ${r.rider.riderCode} ${r.motorbike?.registrationNumber ?? ''}`.toLowerCase().includes(needle)) return false;
    if (view.value === 'unmarked') return !local[r.rider.id] || r.status === null;
    if (view.value === 'absent') return local[r.rider.id] === 'ABSENT';
    return true;
  });
});

const liveCounts = computed(() => {
  const c = { PRESENT: 0, ABSENT: 0, AWAY: 0, UNMARKED: 0 };
  for (const r of rows.value) {
    const s = local[r.rider.id];
    if (!s) c.UNMARKED++;
    else if (s === 'PRESENT') c.PRESENT++;
    else if (s === 'ABSENT') c.ABSENT++;
    else c.AWAY++;
  }
  return c;
});

const options = [
  { value: 'PRESENT' as const, label: 'Present', short: 'Present', tone: 'success' as const, icon: CircleCheck },
  { value: 'ABSENT' as const, label: 'Absent', short: 'Absent', tone: 'danger' as const, icon: CircleX },
  { value: 'APPROVED_LEAVE' as const, label: 'On leave', short: 'Leave', tone: 'warning' as const, icon: Clock },
  { value: 'SICK_OFF' as const, label: 'Sick-off', short: 'Sick', tone: 'info' as const, icon: HeartPulse },
  { value: 'REST_DAY' as const, label: 'Rest day', short: 'Rest', tone: 'neutral' as const, icon: CirclePause },
];

// ── Date stepper ────────────────────────────────────────
function confirmDiscard() {
  return !dirtyCount.value || window.confirm(`You have ${dirtyCount.value} unsaved change${dirtyCount.value === 1 ? '' : 's'}. Discard them?`);
}
function go(d: string) {
  if (d > today || d === date.value || !confirmDiscard()) return;
  date.value = d;
  void router.replace({ query: { ...route.query, date: d === today ? undefined : d } });
}
const dateLabel = computed(() => (date.value === today ? 'Today' : date.value === addDaysIso(today, -1) ? 'Yesterday' : f.date(date.value, 'short')));

// ── Actions ─────────────────────────────────────────────
function markAllPresent() {
  for (const r of unmarked.value) if (r.riderStatus !== 'SUSPENDED') local[r.rider.id] = 'PRESENT';
}
function reset() {
  for (const r of rows.value) {
    local[r.rider.id] = baseline(r);
    notes[r.rider.id] = r.note ?? '';
  }
}

const saving = ref(false);
async function save() {
  const entries = dirtyRows.value.map((r) => ({ riderId: r.rider.id, status: local[r.rider.id] as AttendanceStatus, note: notes[r.rider.id]?.trim() || null }));
  if (!entries.length) return;
  saving.value = true;
  try {
    await api.put('/org/attendance', { date: date.value, entries });
    toast.success(`Attendance saved for ${dateLabel.value.toLowerCase() === 'today' ? 'today' : f.date(date.value, 'short')}`, `${entries.length} rider${entries.length === 1 ? '' : 's'} updated`);
    await register.refresh();
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    saving.value = false;
  }
}

const openNote = ref<string | null>(null);

onBeforeRouteLeave(() => confirmDiscard());
</script>

<template>
  <div class="pb-28 lg:pb-24">
    <BmPageHeader title="Attendance" description="Who is riding today. Leave, sick-off and rest days are filled in for you." />

    <!-- Date stepper -->
    <div class="mb-4 flex items-center gap-2 rounded-full bg-surface p-1.5 ring-1 ring-line">
      <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-field" aria-label="Previous day" @click="go(addDaysIso(date, -1))">
        <ChevronLeft :size="22" />
      </button>
      <label class="relative flex min-w-0 flex-1 flex-col items-center justify-center">
        <span class="text-body-lg font-bold leading-tight text-ink">{{ dateLabel }}</span>
        <span class="text-caption text-ink-faint">{{ f.date(date, 'long') }}</span>
        <input type="date" class="absolute inset-0 cursor-pointer opacity-0" :value="date" :max="today" aria-label="Pick a date" @change="go(($event.target as HTMLInputElement).value)" />
      </label>
      <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-field disabled:opacity-30" :disabled="date >= today" aria-label="Next day" @click="go(addDaysIso(date, 1))">
        <ChevronRight :size="22" />
      </button>
    </div>

    <!-- Counts -->
    <div class="mb-4 grid grid-cols-4 gap-2">
      <div v-for="c in [
        { label: 'Present', value: liveCounts.PRESENT, cls: 'text-success' },
        { label: 'Absent', value: liveCounts.ABSENT, cls: 'text-danger' },
        { label: 'Away', value: liveCounts.AWAY, cls: 'text-info' },
        { label: 'Unmarked', value: liveCounts.UNMARKED, cls: 'text-warning' },
      ]" :key="c.label" class="bm-card flex flex-col items-center px-1 py-3">
        <span :class="['bm-tabular text-h2 font-bold', c.cls]">{{ register.data.value ? c.value : '–' }}</span>
        <span class="text-caption font-semibold text-ink-muted">{{ c.label }}</span>
      </div>
    </div>

    <BmFilterBar>
      <BmSearchInput v-model="q" placeholder="Search rider or plate" class="sm:w-72" />
      <BmSegmented
        v-model="view"
        aria-label="Show"
        class="col-span-full"
        :options="[
          { value: 'all', label: 'Everyone', tone: 'neutral' },
          { value: 'unmarked', label: 'Not saved yet', short: 'Unsaved', tone: 'warning' },
          { value: 'absent', label: 'Absent', tone: 'danger' },
        ]"
      />
      <BmButton v-if="unmarked.length" variant="secondary" :icon="CheckCheck" class="col-span-full sm:ml-auto" @click="markAllPresent">Mark {{ unmarked.length }} unmarked present</BmButton>
    </BmFilterBar>

    <!-- States -->
    <div v-if="register.pending.value && !register.data.value" class="grid gap-3 xl:grid-cols-2">
      <div v-for="i in 6" :key="i" class="bm-skeleton h-32 rounded-card!" />
    </div>
    <BmCard v-else-if="register.error.value && !register.data.value">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load the register" :description="register.error.value.message">
        <template #actions><BmButton variant="secondary" @click="register.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <BmCard v-else-if="!rows.length">
      <BmEmptyState :icon="Users" title="No riders to mark" description="Add riders first. Everyone who isn't terminated appears here every day.">
        <template #actions><BmButton to="/riders/new">Add a rider</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <BmCard v-else-if="!visible.length">
      <BmEmptyState :icon="CalendarCheck" compact title="Nobody matches" description="Try another filter or search." />
    </BmCard>

    <!-- Register -->
    <ul v-else :class="['grid gap-3 xl:grid-cols-2 [&>*]:min-w-0', register.pending.value ? 'opacity-60 transition-opacity' : '']">
      <li
        v-for="r in visible"
        :key="r.rider.id"
        :class="['bm-card flex flex-col gap-3 p-3 min-[400px]:p-4', local[r.rider.id] !== baseline(r) ? 'ring-2 ring-brand-300' : '']"
      >
        <!-- The badge drops under the name when both don't fit, so the name is never cut to a few letters. -->
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <BmAvatar :name="r.rider.fullName" :src="r.rider.photoUrl" />
          <div class="min-w-0 flex-[1_1_8rem]">
            <NuxtLink :to="`/riders/${r.rider.id}`" class="block truncate text-body font-bold text-ink hover:underline">{{ r.rider.fullName }}</NuxtLink>
            <p class="truncate text-small text-ink-faint">{{ r.motorbike?.registrationNumber ?? 'No bike' }} · {{ r.rider.riderCode }}</p>
          </div>
          <BmBadge v-if="r.status === null && r.suggested" tone="info" size="sm">Suggested</BmBadge>
          <BmBadge v-else-if="r.status === null" tone="warning" size="sm" :icon="Clock">Unmarked</BmBadge>
          <BmBadge v-else-if="r.source && r.source !== 'MANUAL'" tone="neutral" size="sm">Auto</BmBadge>
        </div>

        <p v-if="r.riderStatus === 'SUSPENDED'" class="rounded-control bg-danger-bg px-3 py-2 text-small font-semibold text-danger">Suspended. Not expected to ride.</p>
        <BmSegmented
          v-else
          v-model="local[r.rider.id]"
          :options="options"
          :aria-label="`Attendance for ${r.rider.fullName}`"
          class="grid! grid-cols-[repeat(auto-fit,minmax(min(100%,5rem),1fr))] gap-1.5 sm:grid-cols-5 [&>button]:min-w-0 [&>button]:justify-center [&>button]:px-2 max-[399px]:[&>button>svg]:hidden"
        />

        <div v-if="r.riderStatus !== 'SUSPENDED'">
          <button v-if="openNote !== r.rider.id && !notes[r.rider.id]" type="button" class="-my-2 min-h-11 text-small font-semibold text-brand-700 dark:text-brand-300" @click="openNote = r.rider.id">+ Add note</button>
          <BmInput v-else v-model="notes[r.rider.id]" placeholder="Note, e.g. came at 10am" :maxlength="300" :aria-label="`Note for ${r.rider.fullName}`" />
        </div>
      </li>
    </ul>

    <!-- Sticky save bar: sits above the phone tab bar, at the bottom on desktop -->
    <Transition enter-from-class="translate-y-full opacity-0" enter-active-class="transition duration-200" leave-to-class="translate-y-full opacity-0" leave-active-class="transition duration-150">
      <div
        v-if="dirtyCount"
        class="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur lg:bottom-0 lg:left-[264px] lg:px-8"
      >
        <div class="mx-auto flex max-w-[1600px] items-center gap-3">
          <p class="min-w-0 flex-1 text-small font-semibold text-ink">
            {{ dirtyCount }} change{{ dirtyCount === 1 ? '' : 's' }}
            <span class="block text-caption font-medium text-ink-faint sm:inline sm:pl-1">not saved yet</span>
          </p>
          <BmButton variant="ghost" :disabled="saving" @click="reset">Undo</BmButton>
          <BmButton :loading="saving" :icon="CheckCheck" @click="save">Save</BmButton>
        </div>
      </div>
    </Transition>
  </div>
</template>
