<script setup lang="ts">
import { Check, CircleCheck, Copy, KeyRound, MessageSquareText, Smartphone } from 'lucide-vue-next';

/**
 * Shows a rider's one-time login details plus a link to get the rider app, ready to send by
 * WhatsApp or SMS, or to scan from the owner's screen. The password is never retrievable again.
 * Without a password it just (re)sends the app link: the rider uses the password they already have.
 */
/** textSent: the server already texted the link and login to the rider. */
const props = defineProps<{ riderName: string; phone: string; password?: string; doneLabel?: string; textSent?: boolean }>();
const emit = defineEmits<{ done: [] }>();
const open = defineModel<boolean>('open', { default: false });
const copied = ref(false);

const base = String(useRuntimeConfig().public.riderAppUrl || 'https://rider.endeshapay.com').replace(/\/+$/, '');
/** +254712345678 → 0712345678: how riders know their own number. */
const localPhone = computed(() => (props.phone.startsWith('+254') ? `0${props.phone.slice(4)}` : props.phone.replace(/\s/g, '')));
/** The password stays out of the link: links end up in browser history and chat previews. */
const appLink = computed(() => `${base}/get?phone=${encodeURIComponent(localPhone.value)}`);
const firstName = computed(() => props.riderName.trim().split(/\s+/)[0] || props.riderName);

const text = computed(
  () =>
    `Hi ${firstName.value}, here is your EndeshaPay Rider app.\n\n` +
    `1. Open this link and add the app to your phone:\n${appLink.value}\n\n` +
    (props.password
      ? `2. Sign in with\nPhone: ${localPhone.value}\nPassword: ${props.password}\n\n` + `You will choose your own password after you sign in.`
      : `2. Sign in with your phone number ${localPhone.value} and your password.\n\n` + `Forgot your password? Tell me and I will give you a new one.`),
);
const digits = computed(() => props.phone.replace(/\D/g, ''));
const waHref = computed(() => `https://wa.me/${digits.value}?text=${encodeURIComponent(text.value)}`);
const smsHref = computed(() => `sms:${props.phone}?body=${encodeURIComponent(text.value)}`);

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    useToast().error('Could not copy. Select the details and copy them by hand.');
  }
}
function done() {
  open.value = false;
  emit('done');
}
</script>

<template>
  <BmModal
    v-model:open="open"
    :title="`Send ${firstName} the app`"
    :description="password ? 'Send the app link and login now. For security, the password is shown only once.' : 'Send the link to put the app on their phone. They sign in with the password they already have.'"
    size="sm"
    :dismissible="!password"
  >
    <div class="flex flex-col gap-4">
      <p v-if="textSent" role="status" class="flex items-start gap-2 rounded-card bg-success-bg px-4 py-3 text-body font-medium text-success">
        <CircleCheck :size="20" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>We've also sent this to {{ localPhone }} by SMS. You can still send it on WhatsApp too.</span>
      </p>
      <!-- Fastest: send everything in one message. -->
      <div class="grid grid-cols-2 gap-2">
        <a
          :href="waHref"
          target="_blank"
          rel="noopener"
          class="flex min-h-12 items-center justify-center gap-2 rounded-control bg-[#25d366] px-3 text-body font-bold text-[#06301a] hover:bg-[#1fbe5b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#128c4a]"
        >
          <svg viewBox="0 0 24 24" class="size-5" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z" /></svg>
          WhatsApp
        </a>
        <a
          :href="smsHref"
          class="flex min-h-12 items-center justify-center gap-2 rounded-control bg-field px-3 text-body font-bold text-ink hover:bg-line/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <MessageSquareText :size="20" aria-hidden="true" />
          SMS
        </a>
      </div>

      <!-- Rider standing next to you: scan instead. -->
      <div class="flex items-center gap-4 rounded-card border border-line p-3">
        <QrCode :value="appLink" :label="`QR code for ${appLink}`" class="size-28 shrink-0 border border-line" />
        <div class="min-w-0">
          <p class="flex items-center gap-1.5 text-small font-bold text-ink"><Smartphone :size="16" aria-hidden="true" /> Get the app</p>
          <p class="mt-1 text-small text-ink-muted">Rider with you? Let them scan this with their phone camera.</p>
          <a :href="appLink" target="_blank" rel="noopener" class="mt-1.5 block break-all text-small font-semibold text-brand-700 hover:underline dark:text-brand-300">{{ appLink.replace(/^https?:\/\//, '') }}</a>
        </div>
      </div>

      <div v-if="password" class="rounded-card bg-brand-50 p-4 dark:bg-brand-950/50">
        <div class="flex items-center gap-2 text-small font-semibold text-brand-800 dark:text-brand-200"><KeyRound :size="16" /> Login</div>
        <dl class="mt-3 grid gap-3">
          <div>
            <dt class="bm-eyebrow">Phone</dt>
            <dd class="mt-0.5 text-body-lg font-bold text-ink">{{ localPhone }}</dd>
          </div>
          <div>
            <dt class="bm-eyebrow">Temporary password</dt>
            <dd class="mt-0.5 select-all break-all font-mono text-h2 font-bold tracking-wide text-ink">{{ password }}</dd>
          </div>
        </dl>
      </div>
      <p v-if="password" class="text-small text-ink-muted">The rider will be asked to choose their own password the first time they sign in.</p>
    </div>
    <template #footer>
      <BmButton variant="secondary" :icon="copied ? Check : Copy" @click="copy">{{ copied ? 'Copied' : 'Copy message' }}</BmButton>
      <BmButton @click="done">{{ doneLabel ?? (password ? "I've sent it" : 'Done') }}</BmButton>
    </template>
  </BmModal>
</template>
