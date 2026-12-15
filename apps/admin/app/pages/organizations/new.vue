<script setup lang="ts">
import { Check, Copy, KeyRound } from 'lucide-vue-next';
import type { AdminCreatedOrganization } from '@bodamanager/shared';
import { adminCreateOrganizationSchema } from '@bodamanager/validation';

useHead({ title: 'New organisation' });

const api = useApi();
const fmt = useFormat();
const t = useAdminText();
const { load: loadPlans, options: planOptions, plans } = usePlans();
onMounted(() => loadPlans().catch(() => undefined));
if (!t.canWrite.value) await navigateTo('/organizations');

const form = useForm(adminCreateOrganizationSchema, {
  name: '',
  ownerFullName: '',
  ownerPhone: '',
  ownerEmail: '',
  planId: '',
  billingCycle: 'MONTHLY',
  trialDays: undefined,
  timezone: 'Africa/Nairobi',
});
// Loosely typed alias for inputs bound to coerced number fields.
const fv = form.values as Record<string, any>;
const created = ref<AdminCreatedOrganization | null>(null);
const copied = ref(false);

const selectedPlan = computed(() => plans.value?.find((p) => p.id === form.values.planId));
const cycleOptions = [
  { label: 'Monthly', value: 'MONTHLY' },
  { label: 'Annual', value: 'ANNUAL' },
];

async function submit() {
  // Blank trial days means "use the plan default", not zero.
  if (form.values.trialDays === '' || form.values.trialDays === null) form.values.trialDays = undefined;
  const res = await form.submit((data) => api.post<AdminCreatedOrganization>('/admin/organizations', data));
  if (res) created.value = res;
}

async function copy() {
  if (!created.value) return;
  const c = created.value.ownerCredentials;
  await navigator.clipboard.writeText(`BodaManager owner login\nPhone/email: ${c.identifier}\nTemporary password: ${c.temporaryPassword}`);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}
</script>

<template>
  <div class="flex max-w-5xl flex-col gap-5">
    <BmPageHeader title="New organisation" description="Creates the organisation, its owner account and its first subscription." back="/organizations" back-label="Organisations" />

    <BmCard v-if="created" title="Organisation created">
      <p class="text-body">
        <strong>{{ created.organization.name }}</strong> is ready. Share these one-time credentials with the owner over a trusted channel.
        They will be asked to set their own password at first sign in.
      </p>
      <div class="mt-4 rounded-control border border-line bg-field p-4 font-mono text-body">
        <p>Login: {{ created.ownerCredentials.identifier }}</p>
        <p class="flex items-center gap-2"><KeyRound class="size-4" aria-hidden="true" /> {{ created.ownerCredentials.temporaryPassword }}</p>
      </div>
      <p class="mt-2 text-small text-warning">This password is shown only once.</p>
      <template #footer>
        <div class="flex flex-wrap justify-end gap-2">
          <BmButton variant="secondary" :icon="copied ? Check : Copy" @click="copy">{{ copied ? 'Copied' : 'Copy credentials' }}</BmButton>
          <BmButton :to="`/organizations/${created.organization.id}`">Open organisation</BmButton>
        </div>
      </template>
    </BmCard>

    <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <p v-if="form.errors._form" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ form.errors._form }}</p>
      <BmCard title="Business">
        <div class="grid gap-4 sm:grid-cols-2">
          <BmInput v-model="form.values.name" label="Organisation name" required :error="form.errors.name" class="sm:col-span-2" />
          <BmInput v-model="form.values.timezone" label="Timezone" hint="IANA name, e.g. Africa/Nairobi" :error="form.errors.timezone" />
        </div>
      </BmCard>
      <BmCard title="Owner account" description="The owner signs in to the owner dashboard with this phone number.">
        <div class="grid gap-4 sm:grid-cols-2">
          <BmInput v-model="form.values.ownerFullName" label="Full name" required :error="form.errors.ownerFullName" class="sm:col-span-2" />
          <BmInput v-model="form.values.ownerPhone" label="Phone" type="tel" inputmode="tel" required placeholder="0712 345 678" :error="form.errors.ownerPhone" />
          <BmInput v-model="form.values.ownerEmail" label="Email (optional)" type="email" :error="form.errors.ownerEmail" />
        </div>
      </BmCard>
      <BmCard title="Subscription">
        <div class="grid gap-4 sm:grid-cols-3">
          <BmSelect v-model="form.values.planId" :options="planOptions" label="Plan" placeholder="Choose a plan" required :error="form.errors.planId" />
          <BmSelect v-model="form.values.billingCycle" :options="cycleOptions" label="Billing" :error="form.errors.billingCycle" />
          <BmInput
            v-model="fv.trialDays"
            label="Trial days"
            type="number"
            inputmode="numeric"
            :placeholder="selectedPlan ? String(selectedPlan.trialDays) : '14'"
            hint="Blank = plan default"
            :error="form.errors.trialDays"
          />
        </div>
        <p v-if="selectedPlan" class="mt-3 text-ink-muted">
          {{ selectedPlan.name }}: {{ fmt.money(selectedPlan.monthlyPrice) }}/month or {{ fmt.money(selectedPlan.annualPrice) }}/year ·
          up to {{ selectedPlan.maxMotorbikes ?? 'unlimited' }} bikes and {{ selectedPlan.maxRiders ?? 'unlimited' }} riders
        </p>
      </BmCard>
      <div class="flex justify-end gap-2">
        <BmButton variant="secondary" to="/organizations">Cancel</BmButton>
        <BmButton type="submit" :loading="form.submitting.value">Create organisation</BmButton>
      </div>
    </form>
  </div>
</template>
