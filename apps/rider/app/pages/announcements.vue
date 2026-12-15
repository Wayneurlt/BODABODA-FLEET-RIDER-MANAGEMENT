<script setup lang="ts">
import { Megaphone } from 'lucide-vue-next';
import type { AnnouncementDto, Paginated } from '@bodamanager/shared';

definePageMeta({ title: 'Messages from boss', back: true });
useHead({ title: 'Announcements · BodaManager Rider' });

const api = useApi();
const fmt = useFormat();
const items = ref<AnnouncementDto[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    items.value = (await api.get<Paginated<AnnouncementDto>>('/me/announcements', { pageSize: 50 })).data;
  } catch (e: any) {
    error.value = e?.message ?? 'Could not load messages.';
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>

<template>
  <div class="flex flex-col gap-3">
    <BmSkeleton v-if="loading" class="h-28 rounded-card" />
    <div v-else-if="error" class="rounded-card border border-line bg-surface p-5 text-center">
      <p>{{ error }}</p>
      <BmButton class="mt-3" variant="secondary" @click="load">Try again</BmButton>
    </div>
    <BmEmptyState v-else-if="!items.length" :icon="Megaphone" title="No messages yet" description="Announcements from your boss will appear here." />
    <template v-else>
    <article v-for="a in items" :key="a.id" class="rounded-card border border-line bg-surface p-5">
      <p class="text-small text-ink-faint">{{ fmt.dateTime(a.publishedAt) }}<template v-if="a.createdByName"> · {{ a.createdByName }}</template></p>
      <h2 class="mt-1 text-h3 font-bold">{{ a.title }}</h2>
      <p class="mt-2 whitespace-pre-line text-body">{{ a.body }}</p>
    </article>
    </template>
  </div>
</template>
