<script setup lang="ts">
import { Layers, Motorbike, Pencil, Plus } from 'lucide-vue-next';
import type { PlanDto } from '@endeshapay/shared';
import { planSchema, updatePlanSchema } from '@endeshapay/validation';

useHead({ title: 'Pricing' });

const api = useApi();
const fmt = useFormat();
const toast = useToast();
const t = useAdminText();
const { plans, load } = usePlans();
const pending = ref(true);
const loadError = ref<string | null>(null);

async function refresh() {
  pending.value = true;
  loadError.value = null;
  try {
    await load(true);
  } catch (e: any) {
    loadError.value = e?.message ?? 'Could not load plans';
  } finally {
    pending.value = false;
  }
}
onMounted(refresh);

// The per-bike price list every owner pays on. Older tier plans are kept for anyone still on them.
const perBike = computed(() => plans.value?.find((p) => p.code === 'PER_BIKE') ?? null);
const sorted = computed(() =>
  [...(plans.value ?? [])].filter((p) => p.code !== 'PER_BIKE').sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder),
);
const yearlySaving = computed(() => {
  const p = perBike.value;
  if (!p) return 0;
  const m12 = Number(p.monthlyPrice) * 12;
  return m12 > 0 && Number(p.annualPrice) < m12 ? Math.round((1 - Number(p.annualPrice) / m12) * 100) : 0;
});

// Drawer
const editing = ref<PlanDto | null>(null);
const open = ref(false);
const createForm = useForm(planSchema, {});
const editForm = useForm(updatePlanSchema, {});
const form = computed(() => (editing.value ? editForm : createForm));
const fv = computed(() => form.value.values as Record<string, any>);

function openCreate() {
  editing.value = null;
  createForm.reset({ code: '', name: '', description: '', monthlyPrice: '', annualPrice: '', maxMotorbikes: '', maxRiders: '', trialDays: 14, isActive: true, sortOrder: 0 });
  open.value = true;
}
function openEdit(p: PlanDto) {
  editing.value = p;
  editForm.reset({
    name: p.name,
    description: p.description ?? '',
    monthlyPrice: p.monthlyPrice,
    annualPrice: p.annualPrice,
    maxMotorbikes: p.maxMotorbikes ?? '',
    maxRiders: p.maxRiders ?? '',
    trialDays: p.trialDays,
    isActive: p.isActive,
    sortOrder: p.sortOrder,
  });
  open.value = true;
}

/** Empty limit fields mean "unlimited" (null), not zero. */
function normaliseLimits(v: Record<string, unknown>) {
  for (const k of ['maxMotorbikes', 'maxRiders']) if (v[k] === '' || v[k] === undefined) v[k] = null;
}

async function save() {
  const f = form.value;
  normaliseLimits(f.values);
  const ok = await f.submit((d: unknown) =>
    (editing.value ? api.patch(`/admin/plans/${editing.value.id}`, d) : api.post('/admin/plans', d)).then(() => true),
  );
  if (ok) {
    toast.success(editing.value ? 'Plan updated' : 'Plan created');
    open.value = false;
    refresh();
  }
}

// Deactivate / reactivate
const toggling = ref<PlanDto | null>(null);
const toggleBusy = ref(false);
async function toggleActive() {
  const p = toggling.value;
  if (!p) return;
  toggleBusy.value = true;
  try {
    await api.patch(`/admin/plans/${p.id}`, { isActive: !p.isActive });
    toast.success(p.isActive ? 'Plan deactivated' : 'Plan reactivated');
    toggling.value = null;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not update the plan');
  } finally {
    toggleBusy.value = false;
  }
}

const limit = (n: number | null) => (n === null ? 'Unlimited' : fmt.number(n));
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Pricing" description="Owners pay for each bike, monthly or yearly. A new price applies from each owner's next payment." />

    <BmCard v-if="perBike">
      <template #header>
        <div class="flex items-center gap-2">
          <Motorbike :size="20" class="text-brand-600" aria-hidden="true" />
          <h2 class="text-h3 font-bold">Price per bike</h2>
        </div>
      </template>
      <template v-if="t.canWrite.value" #actions>
        <BmButton variant="secondary" size="sm" :icon="Pencil" @click="openEdit(perBike)">Change prices</BmButton>
      </template>
      <div class="grid gap-4 sm:grid-cols-3">
        <div>
          <p class="bm-eyebrow">Monthly</p>
          <p class="text-figure font-bold bm-tabular">{{ fmt.money(perBike.monthlyPrice) }}</p>
          <p class="text-ink-muted">per bike a month</p>
        </div>
        <div>
          <p class="bm-eyebrow">Yearly</p>
          <p class="text-figure font-bold bm-tabular">{{ fmt.money(perBike.annualPrice) }}</p>
          <p class="text-ink-muted">per bike a year<template v-if="yearlySaving"> · {{ yearlySaving }}% cheaper</template></p>
        </div>
        <div>
          <p class="bm-eyebrow">Free trial</p>
          <p class="text-figure font-bold bm-tabular">{{ perBike.trialDays }} days</p>
          <p class="text-ink-muted">{{ fmt.number(perBike.activeSubscriptions) }} owners on this price</p>
        </div>
      </div>
      <p class="mt-4 border-t border-line pt-4 text-ink-muted">
        Adding a bike in a paid period costs its share of the period that is left. To give one owner a different price, open the owner and choose <strong>Price and bikes</strong>.
      </p>
    </BmCard>

    <div class="flex items-center justify-between gap-3 pt-2">
      <div>
        <h2 class="text-h3 font-bold">Older plans</h2>
        <p class="text-ink-muted">Fixed-price plans, kept for owners still on them. New owners pay per bike.</p>
      </div>
      <BmButton v-if="t.canWrite.value" variant="secondary" size="sm" :icon="Plus" @click="openCreate">New plan</BmButton>
    </div>

    <div v-if="loadError" class="bm-card p-5">
      <p>{{ loadError }}</p>
      <BmButton class="mt-3" variant="secondary" size="sm" @click="refresh">Retry</BmButton>
    </div>
    <div v-else-if="pending && !plans" class="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <BmSkeleton v-for="i in 3" :key="i" class="h-56 rounded-card" />
    </div>
    <BmEmptyState v-else-if="!sorted.length" :icon="Layers" title="No older plans" compact />
    <div v-else class="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <BmCard v-for="p in sorted" :key="p.id" :class="p.isActive ? '' : 'opacity-70'">
        <template #header>
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-h3 font-bold">{{ p.name }}</h2>
              <BmBadge size="sm" :tone="p.isActive ? 'success' : 'neutral'">{{ p.isActive ? 'Active' : 'Inactive' }}</BmBadge>
            </div>
            <p class="font-mono text-[12px] text-ink-faint">{{ p.code }}</p>
          </div>
        </template>
        <template v-if="t.canWrite.value" #actions>
          <BmButton variant="ghost" size="sm" :icon="Pencil" :aria-label="`Edit ${p.name}`" @click="openEdit(p)" />
        </template>
        <p class="text-figure font-bold bm-tabular">{{ fmt.money(p.monthlyPrice) }}<span class="text-body font-medium text-ink-muted"> /month</span></p>
        <p class="text-ink-muted">{{ fmt.money(p.annualPrice) }} /year</p>
        <p v-if="p.description" class="mt-3 text-ink-muted">{{ p.description }}</p>
        <dl class="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
          <dt class="text-ink-muted">Motorbikes</dt><dd class="text-right font-semibold">{{ limit(p.maxMotorbikes) }}</dd>
          <dt class="text-ink-muted">Riders</dt><dd class="text-right font-semibold">{{ limit(p.maxRiders) }}</dd>
          <dt class="text-ink-muted">Trial</dt><dd class="text-right font-semibold">{{ p.trialDays }} days</dd>
          <dt class="text-ink-muted">Subscribers</dt><dd class="text-right font-semibold">{{ fmt.number(p.activeSubscriptions) }}</dd>
        </dl>
        <template v-if="t.canWrite.value" #footer>
          <BmButton variant="ghost" size="sm" @click="toggling = p">{{ p.isActive ? 'Deactivate' : 'Reactivate' }}</BmButton>
        </template>
      </BmCard>
    </div>

    <BmDrawer v-model:open="open" :title="editing ? `Edit ${editing.name}` : 'New plan'">
      <form id="plan-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <p v-if="form.errors._form" role="alert" class="rounded-control bg-danger-bg px-3 py-2 text-danger">{{ form.errors._form }}</p>
        <BmInput v-if="!editing" v-model="createForm.values.code" label="Code" hint="Permanent identifier, e.g. FLEET_50" :error="createForm.errors.code" />
        <template v-if="editing?.code === 'PER_BIKE'">
          <BmMoneyInput v-model="form.values.monthlyPrice" label="Price per bike a month" :error="form.errors.monthlyPrice" />
          <BmMoneyInput v-model="form.values.annualPrice" label="Price per bike a year" hint="Make it less than 12 months to reward paying yearly." :error="form.errors.annualPrice" />
          <BmInput v-model="fv.trialDays" label="Free trial for new owners (days)" type="number" inputmode="numeric" :error="form.errors.trialDays" />
          <p class="text-ink-muted">New prices apply from each owner's next payment. What owners already paid for is not changed.</p>
        </template>
        <template v-else>
        <BmInput v-model="form.values.name" label="Name" :error="form.errors.name" />
        <BmTextarea v-model="form.values.description" label="Description" :rows="2" :error="form.errors.description" />
        <div class="grid grid-cols-2 gap-3">
          <BmMoneyInput v-model="form.values.monthlyPrice" label="Monthly price" :error="form.errors.monthlyPrice" />
          <BmMoneyInput v-model="form.values.annualPrice" label="Annual price" :error="form.errors.annualPrice" />
          <BmInput v-model="fv.maxMotorbikes" label="Max motorbikes" type="number" inputmode="numeric" placeholder="Unlimited" :error="form.errors.maxMotorbikes" />
          <BmInput v-model="fv.maxRiders" label="Max riders" type="number" inputmode="numeric" placeholder="Unlimited" :error="form.errors.maxRiders" />
          <BmInput v-model="fv.trialDays" label="Trial days" type="number" inputmode="numeric" :error="form.errors.trialDays" />
          <BmInput v-model="fv.sortOrder" label="Sort order" type="number" inputmode="numeric" :error="form.errors.sortOrder" />
        </div>
        <BmCheckbox v-model="form.values.isActive" label="Available for new subscriptions" />
        <p v-if="editing && editing.activeSubscriptions" class="text-warning">
          Price changes apply to new subscriptions and renewals; {{ editing.activeSubscriptions }} current subscriptions keep their amount until renewal.
        </p>
        </template>
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
        <BmButton type="submit" form="plan-form" :loading="form.submitting.value">Save</BmButton>
      </template>
    </BmDrawer>

    <BmConfirmDialog
      :open="!!toggling"
      :title="toggling?.isActive ? `Deactivate ${toggling?.name}?` : `Reactivate ${toggling?.name}?`"
      :message="toggling?.isActive ? 'It can no longer be chosen for new subscriptions. Existing subscribers are unaffected.' : 'It becomes available for new subscriptions again.'"
      :confirm-label="toggling?.isActive ? 'Deactivate' : 'Reactivate'"
      :tone="toggling?.isActive ? 'danger' : 'primary'"
      :loading="toggleBusy"
      @update:open="(v) => { if (!v) toggling = null; }"
      @confirm="toggleActive"
    />
  </div>
</template>
