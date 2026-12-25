<script setup lang="ts">
import { Building2, CalendarClock, KeyRound, LogOut, Monitor, Moon, Sun, TriangleAlert } from 'lucide-vue-next';
import type { Component } from 'vue';
import type { LeaveTypeDto, OptionalFeature, OrganizationDto } from '@endeshapay/shared';
import { updateOrganizationSchema, updateOrgSettingsSchema } from '@endeshapay/validation';

useHead({ title: 'Settings' });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const theme = useTheme();
const f = useFormat();
const { org, load, loading } = useOrg();
const lookups = useLookups();

const canEdit = computed(() => auth.can('org.update'));

// What I use: switching a part off hides it from the menu for everyone in this business. Nothing is deleted.
const FEATURES: Array<{ key: OptionalFeature; label: string; hint: string }> = [
  { key: 'attendance', label: 'Attendance', hint: 'Mark who worked each day' },
  { key: 'tracking', label: 'Map', hint: 'See bikes on a map from riders’ phones' },
  { key: 'expenses', label: 'Expenses', hint: 'Record money going out' },
  { key: 'maintenance', label: 'Maintenance', hint: 'Services and repair reminders' },
  { key: 'incidents', label: 'Incidents', hint: 'Accidents, offences and damage' },
  { key: 'announcements', label: 'Messages to riders', hint: 'Send one message to all riders' },
];
const savingFeature = ref<string | null>(null);
async function toggleFeature(key: OptionalFeature, on: boolean) {
  const current = new Set(org.value?.settings.hiddenFeatures ?? []);
  if (on) current.delete(key);
  else current.add(key);
  savingFeature.value = key;
  try {
    org.value = await api.patch<OrganizationDto>('/org/settings', { hiddenFeatures: [...current] });
    writeOwnerCache('org', org.value);
    toast.success(on ? 'Shown in the menu' : 'Hidden from the menu');
  } catch (e) {
    toast.error(errorMessage(e));
  } finally {
    savingFeature.value = null;
  }
}
const loadError = ref<string | null>(null);

const profile = useForm(updateOrganizationSchema, { name: '', phone: '', email: '', address: '', timezone: 'Africa/Nairobi' });
const settings = useForm(updateOrgSettingsSchema, {
  waiveOnApprovedLeave: true,
  waiveOnApprovedSickOff: true,
  allowCustomAmounts: true,
  defaultDueTime: '21:00',
  defaultRestDays: [] as number[],
  expiryReminderDays: 30,
});

function fill(o: OrganizationDto) {
  profile.reset({ name: o.name, phone: o.phone ?? '', email: o.email ?? '', address: o.address ?? '', timezone: o.timezone });
  settings.reset({
    waiveOnApprovedLeave: o.settings.waiveOnApprovedLeave,
    waiveOnApprovedSickOff: o.settings.waiveOnApprovedSickOff,
    allowCustomAmounts: o.settings.allowCustomAmounts,
    defaultDueTime: o.settings.defaultDueTime,
    defaultRestDays: [...o.settings.defaultRestDays],
    expiryReminderDays: o.settings.expiryReminderDays,
  });
}

onMounted(async () => {
  try {
    fill(await load(true));
  } catch (e) {
    loadError.value = errorMessage(e);
  }
  void lookups.loadLeaveTypes().catch(() => undefined);
});

async function saveProfile() {
  const res = await profile.submit((data) => api.patch<OrganizationDto>('/org', data));
  if (res) {
    org.value = res;
    toast.success('Business details saved');
  }
}
async function saveSettings() {
  const res = await settings.submit((data) => api.patch<OrganizationDto>('/org/settings', data));
  if (res) {
    org.value = res;
    toast.success('Payment rules saved', 'They apply from the next schedule day.');
  }
}

const restDays = computed(() => settings.values.defaultRestDays as number[]);
function toggleRest(d: number) {
  const cur = restDays.value;
  settings.values.defaultRestDays = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort();
}

const usage = computed(() => org.value?.usage);
const pctOf = (used: number, max: number | null) => (max ? Math.min(1, used / max) : 0);

const themeOptions: Array<{ key: 'light' | 'dark' | 'system'; icon: Component; label: string }> = [
  { key: 'light', icon: Sun, label: 'Light' },
  { key: 'dark', icon: Moon, label: 'Dark' },
  { key: 'system', icon: Monitor, label: 'System' },
];
const timezones = ['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Kigali', 'Africa/Addis_Ababa', 'Africa/Lagos'].map((t) => ({ label: t.replace('Africa/', '').replace(/_/g, ' '), value: t }));
</script>

<template>
  <div class="max-w-5xl">
    <BmPageHeader title="Settings" description="Your business details, payment rules and plan." />

    <BmCard v-if="loadError && !org" class="mb-6">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load settings" :description="loadError" />
    </BmCard>

    <div class="flex flex-col gap-6">
      <!-- What I use -->
      <BmCard title="What I use" description="Switch off the parts you don't need and they leave the menu. Nothing is deleted; switch them back on any time.">
        <ul class="grid gap-3 sm:grid-cols-2">
          <li v-for="ft in FEATURES" :key="ft.key">
            <BmCheckbox
              :model-value="!(org?.settings.hiddenFeatures ?? []).includes(ft.key)"
              :label="ft.label"
              :description="ft.hint"
              :disabled="!canEdit || savingFeature === ft.key || !org"
              @update:model-value="(v: boolean) => toggleFeature(ft.key, v)"
            />
          </li>
        </ul>
      </BmCard>

      <!-- Business -->
      <BmCard title="Business details" :description="canEdit ? undefined : 'Only the owner can change these.'">
        <div v-if="loading && !org" class="bm-skeleton h-40" />
        <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="saveProfile">
          <fieldset :disabled="!canEdit" class="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <BmInput v-model="profile.values.name" label="Business name" :icon="Building2" :error="profile.errors.name" class="sm:col-span-2" required />
            <BmInput v-model="profile.values.phone" label="Phone" type="tel" inputmode="tel" :error="profile.errors.phone" />
            <BmInput v-model="profile.values.email" label="Email" type="email" inputmode="email" :error="profile.errors.email" />
            <BmInput v-model="profile.values.address" label="Address" :error="profile.errors.address" />
            <BmSelect v-model="profile.values.timezone" label="Time zone" :options="timezones" :error="profile.errors.timezone" hint="Business days and deadlines use this clock." />
          </fieldset>
          <p v-if="profile.errors._form" class="text-small font-semibold text-danger">{{ profile.errors._form }}</p>
          <div v-if="canEdit" class="flex justify-end">
            <BmButton type="submit" class="w-full sm:w-auto" :loading="profile.submitting.value">Save details</BmButton>
          </div>
        </form>
      </BmCard>

      <!-- Rules -->
      <BmCard title="Payment rules" description="Defaults for new rider schedules and how time off affects targets.">
        <div v-if="loading && !org" class="bm-skeleton h-48" />
        <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="saveSettings">
          <fieldset :disabled="!canEdit" class="flex flex-col gap-5">
            <div class="flex flex-col gap-4">
              <BmCheckbox v-model="settings.values.waiveOnApprovedLeave" label="Waive the target on approved leave days" description="Riders on approved leave owe nothing for those days." />
              <BmCheckbox v-model="settings.values.waiveOnApprovedSickOff" label="Waive the target on approved sick-off days" />
              <BmCheckbox v-model="settings.values.allowCustomAmounts" label="Let riders declare any amount" description="When off, riders can only pick the suggested amounts." />
            </div>
            <div class="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <BmInput v-model="settings.values.defaultDueTime" type="time" label="Daily deadline" :error="settings.errors.defaultDueTime" hint="Payments after this time count as late." />
              <BmInput v-model="(settings.values as Record<string, any>).expiryReminderDays" inputmode="numeric" label="Remind me before documents expire (days)" :error="settings.errors.expiryReminderDays" />
            </div>
            <div>
              <p class="mb-2 text-small font-semibold text-ink">Default rest days</p>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(1.75rem,1fr))] gap-1.5 sm:flex sm:flex-wrap">
                <button
                  v-for="(d, i) in WEEKDAYS"
                  :key="d"
                  type="button"
                  :aria-pressed="restDays.includes(i)"
                  :class="[
                    'flex h-11 items-center justify-center rounded-full text-small font-semibold ring-1 transition sm:w-14',
                    restDays.includes(i) ? 'bg-brand-800 text-white ring-brand-800 dark:bg-brand-400 dark:text-brand-950' : 'bg-surface text-ink-muted ring-line hover:bg-field',
                  ]"
                  @click="toggleRest(i)"
                >
                  {{ d }}
                </button>
              </div>
              <p v-if="settings.errors.defaultRestDays" class="mt-1.5 text-small text-danger">{{ settings.errors.defaultRestDays }}</p>
              <p v-else class="mt-1.5 text-small text-ink-faint">No target is generated on rest days.</p>
            </div>
          </fieldset>
          <p v-if="settings.errors._form" class="text-small font-semibold text-danger">{{ settings.errors._form }}</p>
          <div v-if="canEdit" class="flex justify-end">
            <BmButton type="submit" class="w-full sm:w-auto" :loading="settings.submitting.value">Save rules</BmButton>
          </div>
        </form>
      </BmCard>

      <div class="grid gap-6 md:grid-cols-2 [&>*]:min-w-0">
        <!-- Plan -->
        <BmCard title="Plan">
          <div v-if="!org" class="bm-skeleton h-28" />
          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-h3 font-bold">{{ !org.usage.billingEnforced ? 'Free' : (org.subscription?.plan.name ?? (org.status === 'TRIAL' ? 'Free trial' : 'No plan')) }}</p>
              <BmStatusBadge v-if="org.subscription && org.usage.billingEnforced" kind="subscription" :status="org.subscription.status" size="sm" />
            </div>
            <p v-if="!org.usage.billingEnforced" class="mt-1 text-small text-ink-muted">EndeshaPay is free to use. There are no limits on motorbikes or riders.</p>
            <p v-else-if="org.subscription" class="mt-1 text-small text-ink-muted">
              {{ f.money(org.subscription.amount) }} {{ org.subscription.billingCycle === 'ANNUAL' ? 'a year' : 'a month' }} · renews {{ f.date(org.subscription.currentPeriodEnd) }}
            </p>
            <p v-else-if="org.trialEndsAt" class="mt-1 text-small text-ink-muted">Trial ends {{ f.date(org.trialEndsAt) }}</p>
            <div v-if="usage" class="mt-5 flex flex-col gap-4 text-small">
              <div>
                <div class="mb-1.5 flex justify-between"><span class="text-ink-muted">Motorbikes</span><span class="bm-tabular font-semibold">{{ usage.motorbikes }}{{ usage.maxMotorbikes ? ` / ${usage.maxMotorbikes}` : ' · unlimited' }}</span></div>
                <BmProgress v-if="usage.maxMotorbikes" :value="pctOf(usage.motorbikes, usage.maxMotorbikes)" label="Motorbike limit used" />
              </div>
              <div>
                <div class="mb-1.5 flex justify-between"><span class="text-ink-muted">Riders</span><span class="bm-tabular font-semibold">{{ usage.riders }}{{ usage.maxRiders ? ` / ${usage.maxRiders}` : ' · unlimited' }}</span></div>
                <BmProgress v-if="usage.maxRiders" :value="pctOf(usage.riders, usage.maxRiders)" label="Rider limit used" />
              </div>
            </div>
            <BmButton v-if="org.usage.billingEnforced" to="/billing" variant="secondary" size="sm" class="mt-5">Open billing</BmButton>
          </template>
        </BmCard>

        <!-- Account -->
        <BmCard title="Your account">
          <div class="flex items-center gap-3">
            <BmAvatar :name="auth.user?.fullName ?? '?'" />
            <div class="min-w-0">
              <p class="truncate text-body font-bold">{{ auth.user?.fullName }}</p>
              <p class="truncate text-small text-ink-muted">{{ auth.user?.phone ?? auth.user?.email }} · {{ auth.role === 'OWNER' ? 'Owner' : 'Manager' }}</p>
            </div>
          </div>
          <p class="mt-5 mb-2 text-small font-semibold text-ink">Appearance</p>
          <div class="grid grid-cols-3 gap-1 rounded-full bg-field p-1">
            <button
              v-for="o in themeOptions"
              :key="o.key"
              type="button"
              :aria-pressed="theme.preference.value === o.key"
              :class="['flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full text-small font-semibold [&>svg]:shrink-0 max-[399px]:[&>svg]:hidden', theme.preference.value === o.key ? 'bg-surface text-ink shadow-card' : 'text-ink-muted']"
              @click="theme.set(o.key, $event)"
            >
              <component :is="o.icon" :size="15" /> {{ o.label }}
            </button>
          </div>
          <div class="mt-5 grid gap-2 sm:grid-cols-2">
            <BmButton variant="secondary" :icon="KeyRound" to="/change-password">Change password</BmButton>
            <BmButton variant="outline" :icon="LogOut" class="text-danger!" @click="auth.logout()">Sign out</BmButton>
          </div>
        </BmCard>
      </div>

      <!-- Leave types -->
      <BmCard title="Leave types" description="What riders can choose when they apply for leave." padding="none">
        <div v-if="!lookups.leaveTypes.value" class="space-y-3 p-5"><div v-for="i in 3" :key="i" class="bm-skeleton h-10" /></div>
        <BmEmptyState v-else-if="!lookups.leaveTypes.value.length" :icon="CalendarClock" compact title="No leave types" />
        <ul v-else class="divide-y divide-line">
          <li v-for="t in lookups.leaveTypes.value as LeaveTypeDto[]" :key="t.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 sm:px-6">
            <div class="min-w-0 flex-1">
              <p class="text-body font-semibold text-ink">{{ t.name }} <span v-if="!t.isActive" class="text-small font-medium text-ink-faint">(off)</span></p>
              <p v-if="t.description" class="text-small text-ink-muted">{{ t.description }}</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <BmBadge v-if="t.waivesRemittance" tone="success" size="sm">Waives target</BmBadge>
              <BmBadge v-if="t.maxDaysPerYear" tone="neutral" size="sm">{{ t.maxDaysPerYear }} days / year</BmBadge>
              <BmBadge v-if="t.requiresDocument" tone="info" size="sm">Needs document</BmBadge>
            </div>
          </li>
        </ul>
      </BmCard>
    </div>
  </div>
</template>
