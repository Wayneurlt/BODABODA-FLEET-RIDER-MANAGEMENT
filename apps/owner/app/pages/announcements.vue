<script setup lang="ts">
import { Megaphone, Send, TriangleAlert } from 'lucide-vue-next';
import type { AnnouncementDto, Paginated } from '@bodamanager/shared';
import { announcementSchema } from '@bodamanager/validation';

useHead({ title: 'Announcements' });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();

const page = ref(1);
const list = useApiQuery(
  async () => {
    const res = await api.get<Paginated<AnnouncementDto> | AnnouncementDto[]>('/org/announcements', { page: page.value, pageSize: 20 });
    return Array.isArray(res) ? { data: res, meta: { page: 1, pageSize: res.length || 20, total: res.length } } : res;
  },
  { watch: [page] },
);

const canWrite = computed(() => auth.can('announcements.write'));
const composeOpen = ref(false);
const form = useForm(announcementSchema, { title: '', body: '' });
watch(composeOpen, (o) => o && form.reset({ title: '', body: '' }));

async function publish() {
  const res = await form.submit((data) => api.post<AnnouncementDto>('/org/announcements', data));
  if (res) {
    toast.success('Announcement sent', 'Every rider sees it in their app.');
    composeOpen.value = false;
    page.value = 1;
    void list.refresh();
  }
}
</script>

<template>
  <div>
    <BmPageHeader title="Announcements" description="Messages to all your riders. They appear on the rider app home screen.">
      <template v-if="canWrite" #actions>
        <BmButton :icon="Send" @click="composeOpen = true">New announcement</BmButton>
      </template>
    </BmPageHeader>

    <div v-if="list.pending.value && !list.data.value" class="flex flex-col gap-3">
      <div v-for="i in 3" :key="i" class="bm-skeleton h-28 rounded-card!" />
    </div>
    <BmCard v-else-if="list.error.value && !list.data.value">
      <BmEmptyState :icon="TriangleAlert" title="Couldn't load announcements" :description="list.error.value.message">
        <template #actions><BmButton variant="secondary" @click="list.refresh">Try again</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <BmCard v-else-if="!list.data.value?.data.length">
      <BmEmptyState :icon="Megaphone" title="No announcements yet" description="Tell riders about new rules, holiday targets or meetings.">
        <template v-if="canWrite" #actions><BmButton :icon="Send" @click="composeOpen = true">Write the first one</BmButton></template>
      </BmEmptyState>
    </BmCard>
    <ol v-else class="flex max-w-5xl flex-col gap-3">
      <li v-for="a in list.data.value.data" :key="a.id" class="bm-card p-4 sm:p-6">
        <div class="flex items-start gap-3">
          <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"><Megaphone :size="18" /></span>
          <div class="min-w-0 flex-1">
            <h2 class="text-h3 font-bold text-ink">{{ a.title }}</h2>
            <p class="text-small text-ink-faint">{{ a.createdByName ?? 'BodaManager' }} · <BmDate :value="a.publishedAt" format="relative" /></p>
            <p class="mt-3 whitespace-pre-line break-words text-body text-ink-muted">{{ a.body }}</p>
          </div>
        </div>
      </li>
    </ol>
    <BmPagination
      v-if="(list.data.value?.meta.total ?? 0) > (list.data.value?.meta.pageSize ?? 20)"
      class="mt-4 max-w-5xl"
      :page="page"
      :page-size="list.data.value!.meta.pageSize"
      :total="list.data.value!.meta.total"
      @update:page="(p) => (page = p)"
    />

    <BmModal v-model:open="composeOpen" title="New announcement" description="Sent to every active rider. You can't edit it after sending.">
      <form id="announce" class="flex flex-col gap-4" novalidate @submit.prevent="publish">
        <BmInput v-model="form.values.title" label="Title" placeholder="e.g. Holiday targets for Jamhuri Day" :maxlength="120" :error="form.errors.title" required />
        <BmTextarea v-model="form.values.body" label="Message" :rows="6" :maxlength="2000" :error="form.errors.body" required />
        <p class="-mt-2 text-right text-caption text-ink-faint">{{ (form.values.body ?? '').length }} / 2000</p>
        <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
      </form>
      <template #footer>
        <BmButton variant="secondary" @click="composeOpen = false">Cancel</BmButton>
        <BmButton type="submit" form="announce" :icon="Send" :loading="form.submitting.value">Send to riders</BmButton>
      </template>
    </BmModal>
  </div>
</template>
