<script setup lang="ts">
import { Bell, Bike, CalendarDays, ChevronRight, FileText, KeyRound, LogOut, Megaphone, Pencil, Phone, ShieldAlert, Wrench } from 'lucide-vue-next';
import { initials, type RiderProfileDto } from '@endeshapay/shared';
import { fieldErrors, updateOwnProfileSchema } from '@endeshapay/validation';

useHead({ title: 'Me · EndeshaPay Rider' });
const { data: dash } = useRiderDashboard();
const unread = computed(() => dash.value?.unreadNotifications ?? 0);

const api = useApi();
const auth = useAuthStore();
const fmt = useFormat();
const text = useRiderText();
const toast = useToast();
const online = useOnline();

const profile = ref<RiderProfileDto | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    profile.value = await api.get<RiderProfileDto>('/me/profile');
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load your profile.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);

// Edit contact details
const editing = ref(false);
const form = reactive({
  phone: '',
  email: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelation: '',
  residentialArea: '',
});
const errors = ref<Record<string, string>>({});
const saving = ref(false);

function openEdit() {
  const p = profile.value!;
  Object.assign(form, {
    phone: p.phone,
    email: p.email ?? '',
    emergencyContactName: p.emergencyContactName,
    emergencyContactPhone: p.emergencyContactPhone,
    emergencyContactRelation: p.emergencyContactRelation ?? '',
    residentialArea: p.residentialArea ?? '',
  });
  errors.value = {};
  editing.value = true;
}

async function save() {
  const parsed = updateOwnProfileSchema.safeParse(form);
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    return;
  }
  saving.value = true;
  try {
    profile.value = await api.patch<RiderProfileDto>('/me/profile', parsed.data);
    toast.success('Your details are saved.');
    editing.value = false;
  } catch (e: any) {
    if (e?.code === 'VALIDATION_FAILED' && e.details) errors.value = e.details as Record<string, string>;
    else toast.error(e?.code === 'CONFLICT' ? 'That phone number is already used by someone else.' : e?.message ?? 'Could not save.');
  } finally {
    saving.value = false;
  }
}

async function openDocument(fileId: string) {
  try {
    const { url } = await api.get<{ url: string }>(`/me/files/${fileId}/url`);
    window.open(url, '_blank', 'noopener');
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not open the document.');
  }
}

const loggingOut = ref(false);
async function logout() {
  loggingOut.value = true;
  try {
    await auth.logout(true);
  } finally {
    navigator.serviceWorker?.controller?.postMessage('clear-data');
    clearRiderDashboard();
    loggingOut.value = false;
    await navigateTo('/login');
  }
}

const docLabel: Record<string, string> = {
  NATIONAL_ID: 'National ID',
  DRIVING_LICENCE: 'Driving licence',
  EMPLOYMENT_AGREEMENT: 'Work agreement',
  PSV_BADGE: 'PSV badge',
  GOOD_CONDUCT: 'Good conduct',
  MEDICAL: 'Medical',
  OTHER: 'Document',
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="loading">
      <BmSkeleton class="h-28 rounded-card" />
      <BmSkeleton class="h-48 rounded-card" />
    </template>
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>

    <template v-else-if="profile">
      <section class="flex items-center gap-4 rounded-card border border-line bg-surface p-5">
        <span class="flex size-16 shrink-0 items-center justify-center rounded-full bg-brand-100 text-h2 font-bold text-brand-800">
          {{ initials(profile.fullName) }}
        </span>
        <div class="min-w-0">
          <h1 class="truncate text-h2 font-bold">{{ profile.fullName }}</h1>
          <p class="text-body text-ink-muted">{{ profile.riderCode }} · {{ profile.organizationName }}</p>
          <BmStatusBadge class="mt-1" kind="rider" :status="profile.status" audience="rider" />
        </div>
      </section>

      <nav aria-label="Shortcuts" class="divide-y divide-line rounded-card border border-line bg-surface">
        <NuxtLink v-for="l in [
          { to: '/leave', label: 'Days off', hint: 'Ask for a day off, see answers', icon: CalendarDays, badge: 0 },
          { to: '/bike', label: 'My bike', hint: 'Report problems and repairs, with photos', icon: Wrench, badge: 0 },
          { to: '/notifications', label: 'Messages', hint: 'Updates about your payments and requests', icon: Bell, badge: unread },
          { to: '/announcements', label: 'News from boss', hint: 'Announcements for all riders', icon: Megaphone, badge: 0 },
        ]" :key="l.to" :to="l.to" class="flex min-h-16 items-center gap-3 px-5 py-2 hover:bg-hover">
          <component :is="l.icon" class="size-6 text-brand-600" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block text-body-lg font-bold">{{ l.label }}</span>
            <span class="block text-small text-ink-muted">{{ l.hint }}</span>
          </span>
          <span v-if="l.badge" class="min-w-6 rounded-full bg-danger px-1.5 text-center text-small font-bold leading-6 text-white">{{ l.badge }}</span>
          <ChevronRight class="size-5 text-ink-faint" aria-hidden="true" />
        </NuxtLink>
      </nav>

      <BmPushCard who="payment reminders and your boss's answers" />

      <section class="rounded-card border border-line bg-surface p-5">
        <h2 class="flex items-center gap-2 text-h3 font-bold"><Bike class="size-5 text-brand-600" aria-hidden="true" /> My work</h2>
        <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body">
          <dt class="text-ink-muted">Bike</dt>
          <dd class="font-semibold">
            {{ profile.motorbike ? `${profile.motorbike.registrationNumber} · ${profile.motorbike.make} ${profile.motorbike.model}` : 'Not assigned' }}
          </dd>
          <dt class="text-ink-muted">Target</dt>
          <dd class="font-semibold">{{ profile.schedule ? text.describeSchedule(profile.schedule) : 'Not set yet' }}</dd>
          <dt class="text-ink-muted">Started</dt>
          <dd>{{ fmt.date(profile.employedOn) }}</dd>
          <template v-if="profile.licenceNumber">
            <dt class="text-ink-muted">Licence</dt>
            <dd>
              {{ profile.licenceNumber }}
              <span v-if="profile.licenceExpiry" class="text-ink-muted">(expires {{ fmt.date(profile.licenceExpiry) }})</span>
            </dd>
          </template>
        </dl>
      </section>

      <section class="rounded-card border border-line bg-surface p-5">
        <div class="flex items-center justify-between">
          <h2 class="flex items-center gap-2 text-h3 font-bold"><Phone class="size-5 text-brand-600" aria-hidden="true" /> Contact details</h2>
          <BmButton variant="ghost" size="sm" :disabled="!online" @click="openEdit"><Pencil class="size-4" aria-hidden="true" /> Edit</BmButton>
        </div>
        <dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body">
          <dt class="text-ink-muted">Phone</dt>
          <dd>{{ profile.phone }}</dd>
          <dt class="text-ink-muted">Email</dt>
          <dd>{{ profile.email ?? '—' }}</dd>
          <dt class="text-ink-muted">Lives in</dt>
          <dd>{{ profile.residentialArea ?? '—' }}</dd>
          <dt class="text-ink-muted">National ID</dt>
          <dd>{{ profile.nationalIdMasked }}</dd>
        </dl>
        <div class="mt-4 flex gap-3 rounded-control bg-field p-3">
          <ShieldAlert class="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <div class="text-body">
            <p class="font-semibold">Emergency contact</p>
            <p>
              {{ profile.emergencyContactName }}
              <span v-if="profile.emergencyContactRelation" class="text-ink-muted">({{ profile.emergencyContactRelation }})</span>
            </p>
            <p class="text-ink-muted">{{ profile.emergencyContactPhone }}</p>
          </div>
        </div>
      </section>

      <section v-if="profile.documents.length" class="rounded-card border border-line bg-surface">
        <h2 class="flex items-center gap-2 px-5 pt-5 text-h3 font-bold"><FileText class="size-5 text-brand-600" aria-hidden="true" /> My documents</h2>
        <ul class="mt-2 divide-y divide-line">
          <li v-for="doc in profile.documents" :key="doc.id">
            <button type="button" class="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-hover" @click="openDocument(doc.fileId)">
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">{{ doc.title }}</p>
                <p class="text-small text-ink-muted">
                  {{ docLabel[doc.type] ?? 'Document' }}<template v-if="doc.expiresOn"> · expires {{ fmt.date(doc.expiresOn) }}</template>
                </p>
              </div>
              <ChevronRight class="size-5 text-ink-faint" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>

      <RiderLocationCard />

      <nav aria-label="More" class="divide-y divide-line rounded-card border border-line bg-surface">
        <NuxtLink v-for="l in [
          { to: '/change-password', label: 'Change password', icon: KeyRound },
        ]" :key="l.to" :to="l.to" class="flex min-h-14 items-center gap-3 px-5 hover:bg-hover">
          <component :is="l.icon" class="size-5 text-ink-muted" aria-hidden="true" />
          <span class="flex-1 font-semibold">{{ l.label }}</span>
          <ChevronRight class="size-5 text-ink-faint" aria-hidden="true" />
        </NuxtLink>
      </nav>

      <BmButton variant="danger" size="lg" block :loading="loggingOut" @click="logout">
        <LogOut class="size-5" aria-hidden="true" /> Sign out
      </BmButton>
    </template>

    <BmDrawer v-model:open="editing" title="Edit contact details">
      <form id="profile-form" class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <BmInput size="lg" v-model="form.phone" label="Phone number" type="tel" inputmode="tel" :error="errors.phone" hint="You sign in with this number" />
        <BmInput size="lg" v-model="form.email" label="Email (optional)" type="email" :error="errors.email" />
        <BmInput size="lg" v-model="form.residentialArea" label="Where you live (optional)" :error="errors.residentialArea" />
        <p class="pt-2 font-bold">Emergency contact</p>
        <BmInput size="lg" v-model="form.emergencyContactName" label="Name" :error="errors.emergencyContactName" />
        <BmInput size="lg" v-model="form.emergencyContactPhone" label="Phone" type="tel" inputmode="tel" :error="errors.emergencyContactPhone" />
        <BmInput size="lg" v-model="form.emergencyContactRelation" label="Relationship (optional)" placeholder="e.g. Sister" :error="errors.emergencyContactRelation" />
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="editing = false">Cancel</BmButton>
        <BmButton type="submit" form="profile-form" variant="primary" :loading="saving">Save</BmButton>
      </template>
    </BmDrawer>
  </div>
</template>
