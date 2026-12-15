<script setup lang="ts">
import { ArrowLeft, MailCheck, Phone } from 'lucide-vue-next';
import { forgotPasswordSchema } from '@bodamanager/validation';

definePageMeta({ layout: false, public: true, authPage: true });
useHead({ title: 'Reset your password' });

const api = useApi();
const sent = ref(false);
const form = useForm(forgotPasswordSchema, { identifier: '', app: 'owner' });

async function onSubmit() {
  await form.submit(async (data) => {
    await api.post('/auth/forgot-password', data);
    sent.value = true;
  });
}
</script>

<template>
  <BmAuthLayout tagline="Locked out? We'll get you back on the road.">
    <NuxtLink to="/login" class="mb-6 inline-flex items-center gap-1.5 text-small font-semibold text-ink-muted hover:text-ink"><ArrowLeft :size="16" /> Back to sign in</NuxtLink>
    <template v-if="!sent">
      <h1 class="text-[30px] font-extrabold tracking-tight text-ink">Reset your password</h1>
      <p class="mt-1.5 text-body text-ink-muted">Enter the phone number or email on your account and we'll send you a reset link.</p>
      <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
        <BmInput v-model="form.values.identifier" label="Phone number or email" placeholder="0712 345 678" :icon="Phone" autocomplete="username" :error="form.errors.identifier" required />
        <BmButton type="submit" size="lg" block :loading="form.submitting.value">Send reset link</BmButton>
      </form>
    </template>
    <div v-else class="flex flex-col items-start gap-4">
      <span class="flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-700"><MailCheck :size="26" /></span>
      <h1 class="text-[28px] font-extrabold tracking-tight text-ink">Check your messages</h1>
      <p class="text-body text-ink-muted">If an account matches <strong class="text-ink">{{ form.values.identifier }}</strong>, a reset link is on its way. It expires in 30 minutes.</p>
      <BmButton variant="secondary" to="/login">Back to sign in</BmButton>
    </div>
  </BmAuthLayout>
</template>
