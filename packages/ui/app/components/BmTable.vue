<script setup lang="ts" generic="Row extends Record<string, any>">
import { computed, type Component } from 'vue';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox } from 'lucide-vue-next';

export interface BmColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  class?: string;
  hideBelow?: 'sm' | 'md' | 'lg';
  /**
   * Phone card layout (under 640 px) when no `#mobile` slot is given: the first visible column is the
   * card title; others become label/value pairs. 'hidden' drops a column from the card, 'full' spans it.
   */
  mobile?: 'hidden' | 'full';
}

const props = withDefaults(
  defineProps<{
    columns: BmColumn[];
    rows: Row[] | null | undefined;
    loading?: boolean;
    rowKey?: string;
    selectable?: boolean;
    emptyTitle?: string;
    emptyDescription?: string;
    emptyIcon?: Component;
    clickable?: boolean;
    skeletonRows?: number;
    dense?: boolean;
  }>(),
  { rowKey: 'id', emptyTitle: 'Nothing here yet', skeletonRows: 5, emptyIcon: () => Inbox },
);
const emit = defineEmits<{ 'row-click': [row: Row] }>();
const selected = defineModel<string[]>('selected', { default: () => [] });
const sort = defineModel<string | undefined>('sort');
const slots = defineSlots<Record<string, (props: any) => any>>();

const list = computed(() => props.rows ?? []);
const showSkeleton = computed(() => props.loading && !list.value.length);
const allSelected = computed(() => list.value.length > 0 && list.value.every((r) => selected.value.includes(String(r[props.rowKey]))));

function toggleAll() {
  selected.value = allSelected.value ? [] : list.value.map((r) => String(r[props.rowKey]));
}
function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter((x) => x !== id) : [...selected.value, id];
}
function sortState(key: string) {
  const [k, dir] = (sort.value ?? '').split(':');
  return k === key ? (dir as 'asc' | 'desc') : null;
}
function toggleSort(col: BmColumn) {
  if (!col.sortable) return;
  const cur = sortState(col.key);
  sort.value = `${col.key}:${cur === 'desc' ? 'asc' : 'desc'}`;
}
const hideClass = (c: BmColumn) => (c.hideBelow ? { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' }[c.hideBelow] : '');
const mobileCols = computed(() => props.columns.filter((c) => c.mobile !== 'hidden'));
const mobileTitle = computed(() => mobileCols.value[0]);
const mobileRest = computed(() => mobileCols.value.slice(1));
const alignClass = (c: BmColumn) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left');
</script>

<template>
  <div :class="['relative', loading && list.length ? 'opacity-60 transition-opacity' : '']" :aria-busy="loading || undefined">
    <!-- Phone card layout (primary device). Uses the #mobile slot when given, otherwise builds cards from the columns. -->
    <div class="sm:hidden">
      <label v-if="selectable && list.length" class="flex min-h-11 items-center gap-3 border-b border-line px-4 text-small font-semibold text-ink-muted">
        <input type="checkbox" class="size-5 accent-[var(--color-brand-600)]" :checked="allSelected" @change="toggleAll" />
        Select all
      </label>
      <div class="flex flex-col divide-y divide-line">
        <template v-if="showSkeleton">
          <div v-for="i in skeletonRows" :key="i" class="flex flex-col gap-2 px-4 py-4">
            <div class="bm-skeleton h-4 w-1/2" />
            <div class="bm-skeleton h-3 w-1/3" />
          </div>
        </template>
        <template v-else>
          <div
            v-for="row in list"
            :key="String(row[rowKey])"
            :class="[
              'flex items-start gap-3 px-4 py-4',
              clickable ? 'cursor-pointer active:bg-hover' : '',
              selected.includes(String(row[rowKey])) ? 'bg-brand-50 dark:bg-brand-950/40' : '',
            ]"
            @click="clickable && emit('row-click', row)"
          >
            <label v-if="selectable" class="-my-2.5 -ml-2.5 flex size-11 shrink-0 items-center justify-center" @click.stop>
              <input
                type="checkbox"
                class="size-5 accent-[var(--color-brand-600)]"
                :checked="selected.includes(String(row[rowKey]))"
                aria-label="Select row"
                @change="toggle(String(row[rowKey]))"
              />
            </label>
            <div class="min-w-0 flex-1">
              <slot v-if="slots.mobile" name="mobile" :row="row" />
              <template v-else>
                <div v-if="mobileTitle" class="text-body font-semibold text-ink break-words">
                  <slot :name="`cell-${mobileTitle.key}`" :row="row" :value="row[mobileTitle.key]">{{ row[mobileTitle.key] ?? '—' }}</slot>
                </div>
                <dl v-if="mobileRest.length" class="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div v-for="col in mobileRest" :key="col.key" :class="['min-w-0', col.mobile === 'full' || !col.label ? 'col-span-2' : '']">
                    <dt v-if="col.label" class="bm-eyebrow">{{ col.label }}</dt>
                    <dd class="mt-0.5 text-small font-medium text-ink break-words" @click="!col.label && $event.stopPropagation()">
                      <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]">{{ row[col.key] ?? '—' }}</slot>
                    </dd>
                  </div>
                </dl>
              </template>
            </div>
          </div>
        </template>
      </div>
    </div>

    <div class="bm-scroll-x hidden sm:block">
      <table class="w-full border-separate border-spacing-0 text-body">
        <thead>
          <tr>
            <th v-if="selectable" class="sticky top-0 w-12 border-b border-line bg-canvas/70 py-3 pl-5 text-left backdrop-blur">
              <input type="checkbox" class="size-4 accent-[var(--color-brand-600)]" :checked="allSelected" aria-label="Select all" @change="toggleAll" />
            </th>
            <th
              v-for="col in columns"
              :key="col.key"
              scope="col"
              :class="['sticky top-0 border-b border-line bg-canvas/70 px-4 py-3 text-caption font-semibold uppercase tracking-[0.04em] text-ink-faint backdrop-blur first:pl-5 last:pr-5', alignClass(col), hideClass(col), col.class]"
              :aria-sort="sortState(col.key) === 'asc' ? 'ascending' : sortState(col.key) === 'desc' ? 'descending' : undefined"
            >
              <button v-if="col.sortable" type="button" class="inline-flex items-center gap-1 uppercase hover:text-ink" @click="toggleSort(col)">
                {{ col.label }}
                <ArrowUp v-if="sortState(col.key) === 'asc'" :size="12" />
                <ArrowDown v-else-if="sortState(col.key) === 'desc'" :size="12" />
                <ArrowUpDown v-else :size="12" class="opacity-40" />
              </button>
              <template v-else>{{ col.label }}</template>
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-if="showSkeleton">
            <tr v-for="i in skeletonRows" :key="i">
              <td v-if="selectable" class="border-b border-line py-4 pl-5" />
              <td v-for="col in columns" :key="col.key" :class="['border-b border-line px-4 py-4 first:pl-5 last:pr-5', hideClass(col)]">
                <div class="bm-skeleton h-4" :style="{ width: `${50 + ((i * 17 + col.key.length * 7) % 40)}%` }" />
              </td>
            </tr>
          </template>
          <template v-else>
            <tr
              v-for="row in list"
              :key="String(row[rowKey])"
              :class="['group transition-colors hover:bg-hover', clickable ? 'cursor-pointer' : '', selected.includes(String(row[rowKey])) ? 'bg-brand-50 dark:bg-brand-950/40' : '']"
              @click="clickable && emit('row-click', row)"
            >
              <td v-if="selectable" class="border-b border-line py-3 pl-5" @click.stop>
                <input
                  type="checkbox"
                  class="size-4 accent-[var(--color-brand-600)]"
                  :checked="selected.includes(String(row[rowKey]))"
                  :aria-label="`Select row`"
                  @change="toggle(String(row[rowKey]))"
                />
              </td>
              <td
                v-for="col in columns"
                :key="col.key"
                :class="[dense ? 'py-2.5' : 'py-3.5', 'border-b border-line px-4 align-middle first:pl-5 last:pr-5', alignClass(col), hideClass(col), col.class]"
              >
                <slot :name="`cell-${col.key}`" :row="row" :value="row[col.key]">{{ row[col.key] ?? '—' }}</slot>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <BmEmptyState v-if="!loading && !list.length" :icon="emptyIcon" :title="emptyTitle" :description="emptyDescription" compact>
      <template v-if="slots['empty-actions']" #actions><slot name="empty-actions" /></template>
    </BmEmptyState>
  </div>
</template>
