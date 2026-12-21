<script setup lang="ts">
import { BellRing, CalendarPlus, HandCoins, Wallet } from 'lucide-vue-next';

/**
 * A short guide shown once, the first time a rider opens Home on this phone.
 * Four screens, one idea each; "Skip" is always there.
 */
const KEY = 'bm.rider.welcome.v1';
const open = ref(false);
const step = ref(0);

onMounted(() => {
  if (!localStorage.getItem(KEY)) open.value = true;
});
watch(open, (o) => {
  if (!o) localStorage.setItem(KEY, '1');
});

const steps = [
  { icon: Wallet, title: 'Karibu! This is your money page', body: 'The big card shows how much to send your boss today. It turns green when your boss confirms it.' },
  { icon: HandCoins, title: "Sent money? Tap “I've paid”", body: 'Pick the amount and tap Send. On M-Pesa, tap “Paste M-Pesa message” and we fill in the code for you.' },
  { icon: CalendarPlus, title: 'Need a day off?', body: 'Tap “Ask for a day off”. Sick or planned, your boss gets it straight away and you see the answer here.' },
  { icon: BellRing, title: 'Get a reminder', body: 'Turn on alerts and we remind you before your payment is due, and tell you when your boss answers.' },
];
const last = computed(() => step.value === steps.length - 1);

function next() {
  if (last.value) open.value = false;
  else step.value++;
}
</script>

<template>
  <BmModal v-model:open="open" size="sm">
    <div class="flex flex-col items-center gap-4 pt-2 text-center">
      <span class="flex size-20 items-center justify-center rounded-full bg-brand-100 text-brand-700">
        <component :is="steps[step]!.icon" class="size-10" aria-hidden="true" />
      </span>
      <h2 class="text-h2 font-extrabold tracking-tight">{{ steps[step]!.title }}</h2>
      <p class="text-body-lg text-ink-muted">{{ steps[step]!.body }}</p>
      <BmPushCard v-if="last" class="w-full text-left" who="payment reminders and your boss's answers" />
      <div class="flex gap-2" aria-hidden="true">
        <span v-for="(_, i) in steps" :key="i" class="h-2 rounded-full transition-all" :class="i === step ? 'w-6 bg-brand-500' : 'w-2 bg-line'" />
      </div>
      <p class="sr-only">Step {{ step + 1 }} of {{ steps.length }}</p>
    </div>
    <template #footer>
      <BmButton v-if="!last" variant="ghost" @click="open = false">Skip</BmButton>
      <BmButton variant="primary" size="lg" @click="next">{{ last ? 'Start' : 'Next' }}</BmButton>
    </template>
  </BmModal>
</template>
