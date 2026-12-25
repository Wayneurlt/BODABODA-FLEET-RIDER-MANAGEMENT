<script setup lang="ts">
import { Ban, Plus, Receipt, TriangleAlert } from 'lucide-vue-next';
import type { ExpenseDto, ExpenseReport, Paginated } from '@endeshapay/shared';

useHead({ title: 'Expenses' });

const api = useApi();
const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const f = useFormat();
const toast = useToast();
const lookups = useLookups();

const today = todayInTz(auth.timezone);
const filters = reactive({
  category: '' as string,
  motorbikeId: typeof route.query.motorbikeId === 'string' ? route.query.motorbikeId : '',
  from: `${today.slice(0, 8)}01`,
  to: today,
  includeVoided: false,
});
const page = ref(1);
watch(
  () => ({ ...filters }),
  () => (page.value = 1),
);

const list = useApiQuery(
  () =>
    api.get<Paginated<ExpenseDto>>('/org/expenses', {
      category: filters.category,
      motorbikeId: filters.motorbikeId,
      from: filters.from,
      to: filters.to,
      includeVoided: filters.includeVoided ? 'true' : undefined,
      page: page.value,
      pageSize: 25,
      sort: 'expenseDate:desc',
    }),
  { watch: [page, () => ({ ...filters })] },
);
const byCategory = useApiQuery(
  () => api.get<ExpenseReport>('/org/reports/expenses', { from: filters.from, to: filters.to, motorbikeId: filters.motorbikeId || undefined, groupBy: 'category' }),
  { watch: [() => [filters.from, filters.to, filters.motorbikeId]] },
);

const bars = computed(() => (byCategory.data.value?.rows ?? []).map((r) => ({ label: r.label, value: num(r.amount), hint: `${r.count} expense${r.count === 1 ? '' : 's'}` })));

const newOpen = ref(route.query.new === '1');
watch(newOpen, (o) => {
  if (!o && route.query.new) void router.replace({ query: { ...route.query, new: undefined } });
});

const voidOpen = ref(false);
const voidTarget = ref<ExpenseDto | null>(null);
const voiding = ref(false);
async function doVoid(reason?: string) {
  const e = voidTarget.value;
  if (!e) return;
  voiding.value = true;
  try {
    await api.post(`/org/expenses/${e.id}/void`, { reason });
    toast.info('Expense voided', `${f.money(e.amount)} no longer counts against income.`);
    voidOpen.value = false;
    void list.refresh();
    void byCategory.refresh();
  } catch (err) {
    toast.error(errorMessage(err));
  } finally {
    voiding.value = false;
  }
}

function onSaved() {
  void list.refresh();
  void byCategory.refresh();
}

onMounted(() => void lookups.loadMotorbikes().catch(() => undefined));
</script>

<template>
  <div>
    <BmPageHeader title="Expenses" description="What the business spends. Counts against collections in your net income.">
      <template #actions>
        <BmButton :icon="Plus" @click="newOpen = true">Record expense</BmButton>
      </template>
    </BmPageHeader>

    <BmFilterBar>
      <BmSelect v-model="filters.category" size="sm" class="sm:w-48" :options="[{ label: 'All categories', value: '' }, ...expenseCategoryOptions]" aria-label="Category" />
      <BmSelect v-model="filters.motorbikeId" size="sm" class="sm:w-56" :options="[{ label: 'All motorbikes', value: '' }, ...lookups.motorbikeOptions.value]" aria-label="Motorbike" />
      <BmDateInput v-model="filters.from" size="sm" class="sm:w-44" :max="filters.to" aria-label="From" />
      <BmDateInput v-model="filters.to" size="sm" class="sm:w-44" :min="filters.from" :max="today" aria-label="To" />
      <BmCheckbox v-model="filters.includeVoided" label="Show voided" class="col-span-full min-h-11 items-center sm:min-h-10" />
    </BmFilterBar>

    <div class="mb-6 grid gap-4 lg:grid-cols-[1fr_2fr] [&>*]:min-w-0">
      <BmStatTile
        label="Total spent"
        :value="byCategory.data.value ? f.money(byCategory.data.value.total) : null"
        :hint="`${f.date(filters.from, 'short')} – ${f.date(filters.to, 'short')}`"
        :icon="Receipt"
        :loading="byCategory.pending.value && !byCategory.data.value"
      />
      <BmCard title="By category">
        <div v-if="byCategory.pending.value && !byCategory.data.value" class="bm-skeleton h-24" />
        <p v-else-if="!bars.length" class="text-small text-ink-muted">No expenses in this period.</p>
        <BmBarChart v-else :items="bars" :format="(n) => f.money(String(n))" :slot="3" />
      </BmCard>
    </div>

    <BmCard padding="none">
      <BmEmptyState v-if="list.error.value && !list.data.value" :icon="TriangleAlert" title="Couldn't load expenses" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
      <BmTable
        v-else
        :columns="[
          { key: 'description', label: 'Expense' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'category', label: 'Category', hideBelow: 'md' },
          { key: 'motorbike', label: 'Motorbike', hideBelow: 'lg' },
          { key: 'expenseDate', label: 'Date' },
          { key: 'actions', label: '', align: 'right' },
        ]"
        :rows="list.data.value?.data"
        :loading="list.pending.value"
        :empty-icon="Receipt"
        empty-title="No expenses recorded"
        empty-description="Record fuel, spares, parking and insurance to see your real profit."
      >
        <template #cell-description="{ row }">
          <div :class="['min-w-0', row.voidedAt ? 'opacity-60' : '']">
            <p :class="['font-semibold text-ink', row.voidedAt ? 'line-through' : '']">{{ row.description }}</p>
            <p class="text-small text-ink-faint">
              <span class="md:hidden">{{ humanise(row.category) }} · </span>{{ row.recordedByName ?? '—' }}
              <template v-if="row.voidedAt"> · Voided: {{ row.voidReason }}</template>
            </p>
          </div>
        </template>
        <template #cell-amount="{ row }"><BmMoney :value="row.amount" :class="['font-bold', row.voidedAt ? 'line-through opacity-60' : '']" /></template>
        <template #cell-category="{ row }"><BmBadge tone="neutral" size="sm">{{ humanise(row.category) }}</BmBadge></template>
        <template #cell-motorbike="{ row }">
          <NuxtLink v-if="row.motorbike" :to="`/motorbikes/${row.motorbike.id}`" class="-my-3 inline-block py-3 font-medium text-ink hover:underline">{{ row.motorbike.registrationNumber }}</NuxtLink>
          <span v-else class="text-ink-faint">—</span>
        </template>
        <template #cell-expenseDate="{ row }"><BmDate :value="row.expenseDate" class="text-ink-muted" /></template>
        <template #cell-actions="{ row }">
          <BmButton v-if="!row.voidedAt && auth.can('expenses.void')" variant="ghost" size="sm" :icon="Ban" @click.stop="voidTarget = row; voidOpen = true">Void</BmButton>
        </template>
      </BmTable>
      <BmPagination v-if="list.data.value" :page="page" :page-size="list.data.value.meta.pageSize" :total="list.data.value.meta.total" @update:page="(p) => (page = p)" />
    </BmCard>

    <OpsExpenseModal v-model:open="newOpen" @saved="onSaved" />
    <BmConfirmDialog
      v-model:open="voidOpen"
      title="Void this expense?"
      :message="voidTarget ? `${f.money(voidTarget.amount)} · ${voidTarget.description}. It stays on record but stops counting.` : undefined"
      confirm-label="Void expense"
      tone="danger"
      require-reason
      reason-placeholder="e.g. Recorded twice"
      :loading="voiding"
      @confirm="doVoid"
    />
  </div>
</template>
