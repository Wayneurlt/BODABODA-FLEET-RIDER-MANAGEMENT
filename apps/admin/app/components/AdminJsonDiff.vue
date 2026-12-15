<script setup lang="ts">
/**
 * Side-by-side before/after view for audit entries. Top-level keys whose values differ
 * are highlighted; values are rendered as text (never HTML).
 */
const props = defineProps<{ before: unknown; after: unknown }>();

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const show = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v, null, 2));

const rows = computed(() => {
  const b = isObj(props.before) ? props.before : {};
  const a = isObj(props.after) ? props.after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].sort();
  return keys.map((k) => ({ key: k, before: b[k], after: a[k], changed: JSON.stringify(b[k]) !== JSON.stringify(a[k]) }));
});
const structured = computed(() => isObj(props.before) || isObj(props.after));
</script>

<template>
  <div v-if="structured" class="overflow-hidden rounded-control border border-line">
    <table class="w-full table-fixed text-[12px]">
      <thead class="bg-canvas text-left text-ink-faint">
        <tr>
          <th scope="col" class="w-1/4 px-3 py-2 font-semibold uppercase tracking-wide">Field</th>
          <th scope="col" class="px-3 py-2 font-semibold uppercase tracking-wide">Before</th>
          <th scope="col" class="px-3 py-2 font-semibold uppercase tracking-wide">After</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line font-mono">
        <tr v-for="r in rows" :key="r.key" :class="r.changed ? 'bg-warning-bg/60' : ''">
          <th scope="row" class="break-words px-3 py-2 text-left align-top font-semibold">
            {{ r.key }}<span v-if="r.changed" class="sr-only"> (changed)</span>
          </th>
          <td class="whitespace-pre-wrap break-words px-3 py-2 align-top" :class="r.changed ? 'text-danger' : 'text-ink-muted'">{{ show(r.before) }}</td>
          <td class="whitespace-pre-wrap break-words px-3 py-2 align-top" :class="r.changed ? 'text-success' : 'text-ink-muted'">{{ show(r.after) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <div v-else class="grid gap-3 sm:grid-cols-2">
    <pre class="overflow-auto rounded-control bg-field p-3 font-mono text-[12px]">{{ show(before) }}</pre>
    <pre class="overflow-auto rounded-control bg-field p-3 font-mono text-[12px]">{{ show(after) }}</pre>
  </div>
</template>
