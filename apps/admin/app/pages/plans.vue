<script setup lang="ts">
import { Layers, Pencil, Plus } from 'lucide-vue-next';
import type { PlanDto } from '@bodamanager/shared';
import { planSchema, updatePlanSchema } from '@bodamanager/validation';

useHead({ title: 'Plans' });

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

const sorted = computed(() => [...(plans.value ?? [])].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder));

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
    <BmPageHeader title="Plans" description="What organisations can subscribe to. Plans in use are deactivated, never deleted.">
      <template #actions>
        <BmButton v-if="t.canWrite.value" :icon="Plus" @click="openCreate">New plan</BmButton>
      </template>
    </BmPageHeader>

    <div v-if="loadError" class="bm-card p-5">
      <p>{{ loadError }}</p>
      <BmButton class="mt-3" variant="secondary" size="sm" @click="refresh">Retry</BmButton>
    </div>
    <div v-else-if="pending && !plans" class="grid grid-cols-1 [&>*]:min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <BmSkeleton v-for="i in 3" :key="i" class="h-56 rounded-card" />
    </div>
    <BmEmptyState v-else-if="!sorted.length" :icon="Layers" title="No plans yet" description="Create the first plan to start onboarding organisations." />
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
