<script setup lang="ts">
import { ShieldAlert, ShieldCheck } from 'lucide-vue-next';
import type { AuthEventDto } from '@bodamanager/shared';

useHead({ title: 'Security events' });

const fmt = useFormat();
const t = useAdminText();
const filters = reactive({ type: '', from: '', to: '' });
const list = useAdminList<AuthEventDto>('/admin/auth-events', filters, 50);

const typeOptions = [{ label: 'All events', value: '' }, ...Object.entries(t.authEventLabel).map(([value, label]) => ({ label, value }))];

/**
 * Burst detection on the visible page: 5+ failed logins for the same identifier or IP
 * within 10 minutes. Flags credential stuffing or a rider locked out.
 */
const BURST = 5;
const WINDOW_MS = 10 * 60_000;
const bursts = computed(() => {
  const flagged = new Set<string>();
  const failed = list.rows.value.filter((e) => e.type === 'LOGIN_FAILED');
  const groups = new Map<string, AuthEventDto[]>();
  for (const e of failed) {
    for (const key of [e.identifier && `id:${e.identifier}`, e.ip && `ip:${e.ip}`].filter(Boolean) as string[]) {
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
  }
  for (const events of groups.values()) {
    const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
    for (let i = 0; i + BURST - 1 < sorted.length; i++) {
      const span = new Date(sorted[i + BURST - 1]!.at).getTime() - new Date(sorted[i]!.at).getTime();
      if (span <= WINDOW_MS) sorted.slice(i, i + BURST).forEach((e) => flagged.add(e.id));
    }
  }
  return flagged;
});
const reuseCount = computed(() => list.rows.value.filter((e) => e.type === 'REFRESH_REUSE_DETECTED').length);

const columns = [
  { key: 'at', label: 'When' },
  { key: 'type', label: 'Event' },
  { key: 'who', label: 'Account' },
  { key: 'ip', label: 'IP', hideBelow: 'sm' as const },
  { key: 'userAgent', label: 'Device', hideBelow: 'lg' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Security events" description="Authentication activity across the platform. Rows in red need attention." />

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex items-center gap-3 rounded-card border p-4" :class="bursts.size ? 'border-warning/30 bg-warning-bg' : 'border-line bg-surface'">
        <component :is="bursts.size ? ShieldAlert : ShieldCheck" class="size-5" :class="bursts.size ? 'text-warning' : 'text-success'" aria-hidden="true" />
        <p><strong>{{ bursts.size }}</strong> failed logins in bursts ({{ BURST }}+ within 10 minutes) on this page</p>
      </div>
      <div class="flex items-center gap-3 rounded-card border p-4" :class="reuseCount ? 'border-danger/30 bg-danger-bg' : 'border-line bg-surface'">
        <component :is="reuseCount ? ShieldAlert : ShieldCheck" class="size-5" :class="reuseCount ? 'text-danger' : 'text-success'" aria-hidden="true" />
        <p><strong>{{ reuseCount }}</strong> refresh-token reuse detections (session revoked automatically)</p>
      </div>
    </div>

    <BmFilterBar>
      <BmSelect v-model="filters.type" :options="typeOptions" size="sm" class="w-56" aria-label="Event type" />
      <BmDateInput v-model="filters.from" size="sm" aria-label="From" :max="filters.to || undefined" />
      <BmDateInput v-model="filters.to" size="sm" aria-label="To" :min="filters.from || undefined" />
    </BmFilterBar>

    <BmCard padding="none">
      <BmTable
        :columns="columns"
        :rows="list.rows.value"
        :loading="list.pending.value"
        dense
        :empty-icon="ShieldCheck"
        empty-title="No events match"
        :class="list.pending.value && list.rows.value.length ? 'opacity-60' : ''"
      >
        <template #cell-at="{ row }"><span class="whitespace-nowrap bm-tabular">{{ fmt.dateTime(row.at) }}</span></template>
        <template #cell-type="{ row }">
          <span
            class="inline-flex items-center gap-1.5 font-semibold"
            :class="row.type === 'REFRESH_REUSE_DETECTED' || bursts.has(row.id) ? 'text-danger' : row.type === 'LOGIN_FAILED' ? 'text-warning' : ''"
          >
            <ShieldAlert v-if="t.alertTypes.has(row.type)" class="size-4" aria-hidden="true" />
            {{ t.authEventLabel[row.type] ?? row.type }}
            <BmBadge v-if="bursts.has(row.id)" tone="danger" size="sm">Burst</BmBadge>
          </span>
        </template>
        <template #cell-who="{ row }">
          <NuxtLink v-if="row.userId" :to="`/users/${row.userId}`" class="hover:underline">{{ row.userName ?? row.identifier }}</NuxtLink>
          <span v-else class="text-ink-muted">{{ row.identifier ?? 'unknown' }}</span>
        </template>
        <template #cell-ip="{ row }"><span class="font-mono text-[12px]">{{ row.ip ?? '—' }}</span></template>
        <template #cell-userAgent="{ row }"><span class="line-clamp-1 max-w-sm text-ink-muted">{{ row.userAgent ?? '—' }}</span></template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>
  </div>
</template>
