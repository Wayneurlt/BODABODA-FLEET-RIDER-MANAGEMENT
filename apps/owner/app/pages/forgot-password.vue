<script setup lang="ts">
import { ArrowLeft, MailCheck, Phone } from 'lucide-vue-next';
import { forgotPasswordSchema } from '@endeshapay/validation';

definePageMeta({ layout: false, public: true, authPage: true });
useHead({ title: 'Reset your password' });

const api = useApi();
const emailSent = ref(false);
const form = useForm(forgotPasswordSchema, { identifier: '', app: 'owner' });

/** A phone number gets a code by SMS (typed on the next screen); an e-mail address gets a link. */
async function onSubmit() {
  await form.submit(async (data) => {
    await api.post('/auth/forgot-password', data);
    if (data.identifier.includes('@')) emailSent.value = true;
    else await navigateTo({ path: '/reset-password', query: { identifier: data.identifier, sent: '1' } });
  });
}
</script>

<template>
  <BmAuthLayout tagline="Locked out? We'll get you back on the road.">
    <NuxtLink to="/login" class="mb-6 inline-flex items-center gap-1.5 text-small font-semibold text-ink-muted hover:text-ink"><ArrowLeft :size="16" /> Back to sign in</NuxtLink>
    <template v-if="!emailSent">
      <h1 class="text-[30px] font-extrabold tracking-tight text-ink">Reset your password</h1>
      <p class="mt-1.5 text-body text-ink-muted">Enter your phone number for a 6-digit code by SMS, or your email for a reset link.</p>
      <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
        <BmInput v-model="form.values.identifier" label="Phone number or email" placeholder="0712 345 678" :icon="Phone" autocomplete="username" :error="form.errors.identifier" required />
        <BmButton type="submit" size="lg" block :loading="form.submitting.value">Continue</BmButton>
        <NuxtLink to="/reset-password" class="text-center text-small font-semibold text-brand-700 dark:text-brand-300">I already have a code</NuxtLink>
      </form>
    </template>
    <div v-else class="flex flex-col items-start gap-4">
      <span class="flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-700"><MailCheck :size="26" /></span>
      <h1 class="text-[28px] font-extrabold tracking-tight text-ink">Check your email</h1>
      <p class="text-body text-ink-muted">
        If an account matches <strong class="break-all text-ink">{{ form.values.identifier }}</strong>, a reset link is on its way. It works for 30 minutes. Check spam if
        you don't see it.
      </p>
      <BmButton variant="secondary" to="/login">Back to sign in</BmButton>
    </div>
  </BmAuthLayout>
</template>
