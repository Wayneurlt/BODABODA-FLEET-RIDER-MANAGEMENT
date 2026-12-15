<script setup lang="ts">
import { Users } from 'lucide-vue-next';
import { USER_STATUSES, type AdminUserListItem } from '@bodamanager/shared';

useHead({ title: 'Users' });

const route = useRoute();
const fmt = useFormat();
const filters = reactive({
  q: (route.query.q as string) ?? '',
  type: (route.query.type as string) ?? '',
  status: (route.query.status as string) ?? '',
});
const list = useAdminList<AdminUserListItem>('/admin/users', filters);
// The top-bar search can land here while this page is already open.
watch(() => route.query.q, (q) => (filters.q = (q as string) ?? ''));

const typeOptions = [
  { label: 'All types', value: '' },
  { label: 'Owners & managers', value: 'owner' },
  { label: 'Riders', value: 'rider' },
  { label: 'Platform staff', value: 'platform' },
];
const statusOptions = [{ label: 'All statuses', value: '' }, ...USER_STATUSES.map((s) => ({ label: fmt.label(s), value: s }))];
const typeLabel = { owner: 'Owner', rider: 'Rider', platform: 'Staff' } as const;

const columns = [
  { key: 'fullName', label: 'Name' },
  { key: 'type', label: 'Type' },
  { key: 'organizations', label: 'Organisation', hideBelow: 'md' as const },
  { key: 'status', label: 'Status' },
  { key: 'lastLoginAt', label: 'Last sign in', align: 'right' as const, hideBelow: 'sm' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Users" description="Every account on the platform. Rider accounts are masked; find one by its full phone number." />
    <BmFilterBar>
      <BmSearchInput v-model="filters.q" placeholder="Name, phone or email (riders: full phone)" class="w-full sm:w-72" />
      <BmSelect v-model="filters.type" :options="typeOptions" size="sm" class="w-48" aria-label="Type" />
      <BmSelect v-model="filters.status" :options="statusOptions" size="sm" class="w-44" aria-label="Status" />
    </BmFilterBar>
    <BmCard padding="none">
      <BmTable
        :columns="columns"
        :rows="list.rows.value"
        :loading="list.pending.value"
        dense
        clickable
        :empty-icon="Users"
        empty-title="No users match"
        :class="list.pending.value && list.rows.value.length ? 'opacity-60' : ''"
        @row-click="(r) => navigateTo(`/users/${r.id}`)"
      >
        <template #cell-fullName="{ row }">
          <div class="flex items-center gap-2.5">
            <BmAvatar :name="row.fullName" size="sm" />
            <div class="min-w-0">
              <p class="truncate font-semibold">{{ row.fullName }}</p>
              <p class="truncate text-ink-faint">{{ row.phone ?? row.email }}</p>
            </div>
          </div>
        </template>
        <template #cell-type="{ row }">
          <BmBadge :tone="row.type === 'platform' ? 'info' : row.type === 'owner' ? 'brand' : 'neutral'" size="sm">
            {{ row.platformRole ? fmt.label(row.platformRole) : typeLabel[row.type as keyof typeof typeLabel] }}
          </BmBadge>
        </template>
        <template #cell-organizations="{ row }">
          <span v-if="!row.organizations.length" class="text-ink-faint">—</span>
          <span v-else class="truncate">{{ row.organizations.map((o: { name: string }) => o.name).join(', ') }}</span>
        </template>
        <template #cell-status="{ row }"><BmStatusBadge kind="user" :status="row.status" size="sm" /></template>
        <template #cell-lastLoginAt="{ row }">{{ row.lastLoginAt ? fmt.relative(row.lastLoginAt) : 'Never' }}</template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>
  </div>
</template>
