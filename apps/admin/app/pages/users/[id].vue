<script setup lang="ts">
import { Check, Copy, KeyRound, ShieldAlert, UserCheck, UserX } from 'lucide-vue-next';
import type { AdminPasswordReset, AdminUserDetail } from '@endeshapay/shared';

const route = useRoute();
const api = useApi();
const fmt = useFormat();
const toast = useToast();
const t = useAdminText();
const auth = useAuthStore();

const id = computed(() => String(route.params.id));
const { data: user, pending, error, refresh } = useApiQuery(() => api.get<AdminUserDetail>(`/admin/users/${id.value}`), { watch: [id] });
useHead({ title: () => user.value?.fullName ?? 'User' });

const confirming = ref<'ACTIVE' | 'DISABLED' | null>(null);
const busy = ref(false);
async function setStatus(reason?: string) {
  if (!confirming.value) return;
  busy.value = true;
  try {
    await api.post(`/admin/users/${id.value}/status`, { status: confirming.value, reason });
    toast.success(confirming.value === 'DISABLED' ? 'Account deactivated' : 'Account activated');
    confirming.value = null;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not update the account');
  } finally {
    busy.value = false;
  }
}

// Password reset: a one-time password the person must replace at their next sign in.
const confirmingReset = ref(false);
const resetting = ref(false);
const reset = ref<AdminPasswordReset | null>(null);
const copied = ref(false);
async function resetPassword() {
  resetting.value = true;
  try {
    reset.value = await api.post<AdminPasswordReset>(`/admin/users/${id.value}/reset-password`, {});
    confirmingReset.value = false;
    refresh();
  } catch (e: any) {
    toast.error(e?.message ?? 'Could not reset the password');
  } finally {
    resetting.value = false;
  }
}
async function copyReset() {
  if (!reset.value) return;
  await navigator.clipboard.writeText(`EndeshaPay sign in\nLogin: ${reset.value.login}\nTemporary password: ${reset.value.temporaryPassword}`);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}

const isSelf = computed(() => user.value?.id === auth.user?.id);
const columns = [
  { key: 'type', label: 'Event' },
  { key: 'ip', label: 'IP', hideBelow: 'sm' as const },
  { key: 'userAgent', label: 'Device', hideBelow: 'lg' as const },
  { key: 'at', label: 'When', align: 'right' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader :title="user?.fullName ?? 'User'" back="/users" back-label="Users">
      <template #meta>
        <BmStatusBadge v-if="user" kind="user" :status="user.status" />
      </template>
      <template v-if="user && t.canWrite.value && isSelf" #actions>
        <BmButton variant="outline" size="sm" :icon="KeyRound" to="/change-password">Change my password</BmButton>
      </template>
      <template v-else-if="user && t.canWrite.value" #actions>
        <BmButton v-if="!user.masked" variant="outline" size="sm" :icon="KeyRound" @click="confirmingReset = true">Reset password</BmButton>
        <BmButton v-if="user.status !== 'DISABLED'" variant="outline" size="sm" :icon="UserX" @click="confirming = 'DISABLED'">Deactivate</BmButton>
        <BmButton v-else size="sm" :icon="UserCheck" @click="confirming = 'ACTIVE'">Activate</BmButton>
      </template>
    </BmPageHeader>

    <div v-if="error && !user" class="bm-card p-5">
      <p class="font-semibold">{{ error.status === 404 ? 'User not found' : 'Could not load the user' }}</p>
      <BmButton class="mt-3" variant="secondary" size="sm" @click="refresh">Retry</BmButton>
    </div>
    <BmSkeleton v-else-if="!user && pending" class="h-64 rounded-card" />

    <template v-else-if="user">
      <p v-if="user.masked" class="rounded-card bg-info-bg px-4 py-3 text-sm text-info">
        This is a rider account. Its name and contact details belong to the rider's fleet and are masked here.
      </p>
      <div class="grid grid-cols-1 [&>*]:min-w-0 gap-4 xl:grid-cols-3">
        <BmCard title="Account">
          <BmDescriptionList
            :columns="1"
            :items="[
              { label: 'Phone', value: user.phone },
              { label: 'Email', value: user.email },
              { label: 'Type', value: user.platformRole ? fmt.label(user.platformRole) : fmt.label(user.type) },
              { label: 'Created', value: fmt.dateTime(user.createdAt) },
              { label: 'Last sign in', value: user.lastLoginAt ? fmt.dateTime(user.lastLoginAt) : 'Never' },
              { label: 'Active sessions', value: user.activeSessions },
            ]"
          />
        </BmCard>
        <BmCard class="xl:col-span-2" title="Organisations">
          <p v-if="!user.organizations.length" class="text-ink-muted">Not a member of any organisation.</p>
          <ul v-else class="divide-y divide-line">
            <li v-for="o in user.organizations" :key="o.id" class="flex items-center justify-between py-2.5">
              <NuxtLink :to="`/organizations/${o.id}`" class="font-semibold hover:underline">{{ o.name }}</NuxtLink>
              <BmBadge size="sm" :tone="o.role === 'OWNER' ? 'brand' : 'neutral'">{{ fmt.label(o.role) }}</BmBadge>
            </li>
          </ul>
          <p v-if="user.type === 'rider'" class="mt-3 text-ink-faint">
            Rider records (payments, attendance, leave) belong to the organisation and are not shown to platform staff.
          </p>
        </BmCard>
      </div>

      <BmCard title="Sign-in history" padding="none">
        <BmTable :columns="columns" :rows="user.authEvents" dense empty-title="No sign-in activity recorded">
          <template #cell-type="{ row }">
            <span class="flex items-center gap-2" :class="t.alertTypes.has(row.type) ? 'font-semibold text-danger' : ''">
              <ShieldAlert v-if="t.alertTypes.has(row.type)" class="size-4" aria-hidden="true" />
              {{ t.authEventLabel[row.type] ?? row.type }}
            </span>
          </template>
          <template #cell-ip="{ row }"><span class="font-mono text-[12px]">{{ row.ip ?? '—' }}</span></template>
          <template #cell-userAgent="{ row }"><span class="line-clamp-1 max-w-md text-ink-muted">{{ row.userAgent ?? '—' }}</span></template>
          <template #cell-at="{ row }">{{ fmt.dateTime(row.at) }}</template>
        </BmTable>
      </BmCard>
    </template>

    <BmConfirmDialog
      :open="confirmingReset"
      title="Reset this password?"
      message="They get a one-time password, are signed out everywhere and must choose a new password at their next sign in."
      confirm-label="Reset password"
      :loading="resetting"
      @update:open="(v) => (confirmingReset = v)"
      @confirm="resetPassword"
    />

    <BmModal :open="!!reset" title="New one-time password" size="sm" @update:open="(v) => { if (!v) reset = null; }">
      <p class="text-body">Share these with {{ user?.fullName ?? 'them' }} over a trusted channel. They will choose their own password when they sign in.</p>
      <div class="mt-4 rounded-control border border-line bg-field p-4 font-mono text-body break-all">
        <p>Login: {{ reset?.login }}</p>
        <p class="mt-1 flex items-center gap-2"><KeyRound class="size-4 shrink-0" aria-hidden="true" /> {{ reset?.temporaryPassword }}</p>
      </div>
      <p class="mt-2 text-small text-warning">This password is shown only once.</p>
      <template #footer>
        <BmButton variant="secondary" :icon="copied ? Check : Copy" @click="copyReset">{{ copied ? 'Copied' : 'Copy' }}</BmButton>
        <BmButton @click="reset = null">Done</BmButton>
      </template>
    </BmModal>

    <BmConfirmDialog
      :open="!!confirming"
      :title="confirming === 'DISABLED' ? 'Deactivate this account?' : 'Activate this account?'"
      :message="confirming === 'DISABLED' ? 'They are signed out everywhere and cannot sign in until reactivated.' : 'They will be able to sign in again.'"
      :confirm-label="confirming === 'DISABLED' ? 'Deactivate' : 'Activate'"
      :tone="confirming === 'DISABLED' ? 'danger' : 'primary'"
      require-reason
      :loading="busy"
      @update:open="(v) => { if (!v) confirming = null; }"
      @confirm="setStatus"
    />
  </div>
</template>
