<script setup lang="ts">
import { Check, Copy, KeyRound } from 'lucide-vue-next';

/** Shows a rider's one-time login details. The password is never retrievable again. */
const props = defineProps<{ riderName: string; phone: string; password: string; doneLabel?: string }>();
const emit = defineEmits<{ done: [] }>();
const open = defineModel<boolean>('open', { default: false });
const copied = ref(false);

const text = computed(() => `BodaManager Rider app\nPhone: ${props.phone}\nTemporary password: ${props.password}\nYou'll be asked to choose a new password when you sign in.`);

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    useToast().error('Could not copy. Select the password and copy it by hand.');
  }
}
function done() {
  open.value = false;
  emit('done');
}
</script>

<template>
  <BmModal v-model:open="open" :title="`Login for ${riderName}`" description="Share these with the rider now. For security, the password is shown only once." size="sm" :dismissible="false">
    <div class="flex flex-col gap-4">
      <div class="rounded-card bg-brand-50 p-4 dark:bg-brand-950/50">
        <div class="flex items-center gap-2 text-small font-semibold text-brand-800 dark:text-brand-200"><KeyRound :size="16" /> Rider app login</div>
        <dl class="mt-3 grid gap-3">
          <div>
            <dt class="bm-eyebrow">Phone</dt>
            <dd class="mt-0.5 text-body-lg font-bold text-ink">{{ phone }}</dd>
          </div>
          <div>
            <dt class="bm-eyebrow">Temporary password</dt>
            <dd class="mt-0.5 select-all break-all font-mono text-h2 font-bold tracking-wide text-ink">{{ password }}</dd>
          </div>
        </dl>
      </div>
      <p class="text-small text-ink-muted">The rider will be asked to choose their own password the first time they sign in.</p>
    </div>
    <template #footer>
      <BmButton variant="secondary" :icon="copied ? Check : Copy" @click="copy">{{ copied ? 'Copied' : 'Copy details' }}</BmButton>
      <BmButton @click="done">{{ doneLabel ?? "I've shared it" }}</BmButton>
    </template>
  </BmModal>
</template>
