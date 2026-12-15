<script setup lang="ts">
import { ScrollText } from 'lucide-vue-next';
import type { AuditLogDto } from '@bodamanager/shared';

useHead({ title: 'Audit log' });

const fmt = useFormat();
const filters = reactive({ action: '', entityType: '', from: '', to: '' });
const list = useAdminList<AuditLogDto>('/admin/audit-logs', filters, 50);
const selected = ref<AuditLogDto | null>(null);
const drawerOpen = computed({ get: () => !!selected.value, set: (v) => { if (!v) selected.value = null; } });

const columns = [
  { key: 'createdAt', label: 'When' },
  { key: 'action', label: 'Action' },
  { key: 'entity', label: 'Entity', hideBelow: 'md' as const },
  { key: 'actor', label: 'Actor' },
  { key: 'org', label: 'Organisation', hideBelow: 'lg' as const },
  { key: 'ip', label: 'IP', align: 'right' as const, hideBelow: 'lg' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Audit log" description="Platform-level actions: organisations, plans, subscriptions, users and settings. Append-only." />
    <BmFilterBar>
      <BmSearchInput v-model="filters.action" placeholder="Action, e.g. organization.status" class="w-full sm:w-64" />
      <BmSearchInput v-model="filters.entityType" placeholder="Entity type, e.g. Subscription" class="w-full sm:w-56" />
      <BmDateInput v-model="filters.from" size="sm" aria-label="From" :max="filters.to || undefined" />
      <BmDateInput v-model="filters.to" size="sm" aria-label="To" :min="filters.from || undefined" />
    </BmFilterBar>
    <BmCard padding="none">
      <BmTable
        :columns="columns"
        :rows="list.rows.value"
        :loading="list.pending.value"
        dense
        clickable
        :empty-icon="ScrollText"
        empty-title="No audit entries match"
        :class="list.pending.value && list.rows.value.length ? 'opacity-60' : ''"
        @row-click="(r) => (selected = r)"
      >
        <template #cell-createdAt="{ row }"><span class="whitespace-nowrap bm-tabular">{{ fmt.dateTime(row.createdAt) }}</span></template>
        <template #cell-action="{ row }"><code class="rounded-badge bg-field px-1.5 py-0.5 text-[12px]">{{ row.action }}</code></template>
        <template #cell-entity="{ row }">{{ row.entityType }}<span v-if="row.entityId" class="text-ink-faint"> · {{ row.entityId.slice(-8) }}</span></template>
        <template #cell-actor="{ row }">
          {{ row.actorName ?? 'System' }}
          <span v-if="row.actorRole" class="text-ink-faint">({{ fmt.label(row.actorRole) }})</span>
        </template>
        <template #cell-org="{ row }">{{ row.organizationName ?? '—' }}</template>
        <template #cell-ip="{ row }"><span class="font-mono text-[12px]">{{ row.ip ?? '—' }}</span></template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>

    <BmDrawer v-model:open="drawerOpen" size="lg" :title="selected?.action" :description="selected ? fmt.dateTime(selected.createdAt) : undefined">
      <template v-if="selected">
        <BmDescriptionList
          :columns="2"
          :items="[
            { label: 'Actor', value: `${selected.actorName ?? 'System'}${selected.actorRole ? ` (${selected.actorRole})` : ''}` },
            { label: 'Organisation', value: selected.organizationName ?? '—' },
            { label: 'Entity', value: `${selected.entityType}${selected.entityId ? ` ${selected.entityId}` : ''}` },
            { label: 'IP', value: selected.ip ?? '—' },
          ]"
        />
        <h3 class="mb-2 mt-6 text-h3 font-bold">Changes</h3>
        <AdminJsonDiff :before="selected.before" :after="selected.after" />
      </template>
    </BmDrawer>
  </div>
</template>
