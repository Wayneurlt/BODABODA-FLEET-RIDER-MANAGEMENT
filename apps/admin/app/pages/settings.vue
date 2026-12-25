<script setup lang="ts">
import { Construction } from 'lucide-vue-next';
import type { PlatformSettings } from '@endeshapay/validation';
import { platformSettingsSchema } from '@endeshapay/validation';

useHead({ title: 'Settings' });

const api = useApi();
const toast = useToast();
const t = useAdminText();
const form = useForm(platformSettingsSchema, {});
const fv = form.values as PlatformSettings;
const loaded = ref(false);
const loadError = ref<string | null>(null);
const original = ref<PlatformSettings | null>(null);
const confirmMaintenance = ref(false);

async function load() {
  loadError.value = null;
  try {
    const s = await api.get<PlatformSettings>('/admin/settings');
    original.value = s;
    form.reset({ ...s, maintenanceMessage: s.maintenanceMessage ?? '', notifications: { ...s.notifications } });
    loaded.value = true;
  } catch (e: any) {
    loadError.value = e?.message ?? 'Could not load settings';
  }
}
onMounted(load);

const maintenanceChanging = computed(() => !!original.value && form.values.maintenanceMode !== original.value.maintenanceMode);

function requestSave() {
  if (maintenanceChanging.value) confirmMaintenance.value = true;
  else void save();
}

async function save() {
  confirmMaintenance.value = false;
  const res = await form.submit((d) => api.put<PlatformSettings>('/admin/settings', d));
  if (res) {
    original.value = res;
    toast.success('Settings saved');
  }
}

const readOnly = computed(() => !t.canWrite.value);
</script>

<template>
  <div class="flex max-w-5xl flex-col gap-5">
    <BmPageHeader title="Platform settings" description="Defaults for new organisations and platform-wide switches." />

    <div v-if="loadError" class="bm-card p-5">
      <p>{{ loadError }}</p>
      <BmButton class="mt-3" variant="secondary" size="sm" @click="load">Retry</BmButton>
    </div>
    <BmSkeleton v-else-if="!loaded" class="h-96 rounded-card" />

    <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="requestSave">
      <p v-if="readOnly" class="rounded-card bg-info-bg px-4 py-3 text-info">Support accounts can view settings but not change them.</p>
      <p v-if="form.errors._form" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-danger">{{ form.errors._form }}</p>

      <fieldset :disabled="readOnly" class="contents">
        <BmCard title="Branding & defaults">
          <div class="grid gap-4 sm:grid-cols-2">
            <BmInput v-model="form.values.platformName" label="Platform name" :error="form.errors.platformName" class="sm:col-span-2" />
            <BmInput v-model="form.values.defaultCurrency" label="Default currency" :maxlength="3" hint="ISO code, e.g. KES" :error="form.errors.defaultCurrency" />
            <BmInput v-model="form.values.defaultCountry" label="Default country" :maxlength="2" hint="ISO code, e.g. KE" :error="form.errors.defaultCountry" />
            <BmInput v-model="form.values.defaultTimezone" label="Default timezone" hint="e.g. Africa/Nairobi" :error="form.errors.defaultTimezone" class="sm:col-span-2" />
          </div>
        </BmCard>

        <BmCard title="Notifications" description="In-app notifications. SMS and WhatsApp channels arrive in a later release.">
          <div class="flex flex-col gap-3">
            <BmCheckbox v-model="fv.notifications.ownerNewDeclaration" label="Notify owners of new payment declarations" />
            <BmCheckbox v-model="fv.notifications.riderDecision" label="Notify riders when payments, leave or sick-off are decided" />
            <BmCheckbox v-model="fv.notifications.expiryReminders" label="Send insurance, inspection and maintenance reminders" />
          </div>
        </BmCard>

        <BmCard title="Billing" description="EndeshaPay is free while this is off.">
          <BmCheckbox
            v-model="form.values.billingEnforced"
            label="Charge owners per bike"
            description="When on, owners pay for each bike after their free trial, and pay for every extra bike before adding it. Owners whose trial already ended must pay straight away: give them free days first under Organisations → Price and bikes. When off, EndeshaPay is free and nothing expires."
          />
        </BmCard>

        <BmCard>
          <template #header>
            <div class="flex items-center gap-2">
              <Construction class="size-5 text-warning" aria-hidden="true" />
              <h2 class="text-h2 font-bold">Maintenance mode</h2>
            </div>
          </template>
          <BmCheckbox
            v-model="form.values.maintenanceMode"
            label="Put the platform in maintenance mode"
            description="Owners and riders see the message below and cannot sign in or make changes. The console stays available."
          />
          <BmTextarea v-model="form.values.maintenanceMessage" class="mt-4" label="Message shown to users" :rows="2" :error="form.errors.maintenanceMessage" />
        </BmCard>
      </fieldset>

      <div v-if="!readOnly" class="flex justify-end gap-2">
        <BmButton variant="secondary" @click="load">Discard changes</BmButton>
        <BmButton type="submit" :loading="form.submitting.value">Save settings</BmButton>
      </div>
    </form>

    <BmConfirmDialog
      v-model:open="confirmMaintenance"
      :title="form.values.maintenanceMode ? 'Turn ON maintenance mode?' : 'Turn OFF maintenance mode?'"
      :message="form.values.maintenanceMode ? 'Every owner and rider is locked out immediately until you turn it off.' : 'Owners and riders can sign in and work again.'"
      :confirm-label="form.values.maintenanceMode ? 'Turn on' : 'Turn off'"
      :tone="form.values.maintenanceMode ? 'danger' : 'primary'"
      :loading="form.submitting.value"
      @confirm="save"
    />
  </div>
</template>
