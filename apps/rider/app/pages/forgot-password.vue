<script setup lang="ts">
import { Phone, UserRoundCheck } from 'lucide-vue-next';
import { forgotPasswordSchema, fieldErrors } from '@endeshapay/validation';

definePageMeta({ layout: 'auth', public: true, authPage: true });
useHead({ title: 'Forgot password · EndeshaPay Rider' });

const route = useRoute();
const api = useApi();
const remembered = import.meta.client ? (localStorage.getItem('bm.rider.phone') ?? '') : '';
const identifier = ref(typeof route.query.phone === 'string' ? route.query.phone : remembered);
const error = ref<string | undefined>();
const submitting = ref(false);

async function submit() {
  const parsed = forgotPasswordSchema.safeParse({ identifier: identifier.value, app: 'rider' });
  if (!parsed.success) {
    error.value = fieldErrors(parsed.error).identifier;
    return;
  }
  error.value = undefined;
  submitting.value = true;
  try {
    await api.post('/auth/forgot-password', parsed.data);
  } catch {
    /* Same next step either way: we never reveal whether an account exists. */
  } finally {
    submitting.value = false;
  }
  await navigateTo({ path: '/reset-password', query: { phone: parsed.data.identifier, sent: '1' } });
}
</script>

<template>
  <BmAuthLayout tone="rider" compact tagline="Let's get you back in.">
    <div class="flex flex-1 flex-col gap-5">
      <h1 class="text-h1 font-extrabold tracking-tight">Forgot your password?</h1>
      <p class="text-body-lg text-ink-muted">We will send a 6-digit code to your phone by SMS.</p>

      <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
        <BmInput
          v-model="identifier"
          size="lg"
          label="Your phone number"
          type="tel"
          inputmode="tel"
          autocomplete="username"
          placeholder="0712 345 678"
          :error="error"
        >
          <template #leading><Phone class="size-5" aria-hidden="true" /></template>
        </BmInput>
        <BmButton type="submit" variant="primary" size="lg" block :loading="submitting">Send me a code</BmButton>
      </form>

      <NuxtLink to="/reset-password" class="text-center text-body font-bold text-brand-700">I already have a code</NuxtLink>

      <div class="flex gap-3 rounded-card bg-brand-50 p-4">
        <UserRoundCheck class="mt-0.5 size-6 shrink-0 text-brand-700" aria-hidden="true" />
        <p class="text-body">
          <strong>No SMS?</strong> Ask your boss. They can give you a new password from their app in a few seconds.
        </p>
      </div>

      <NuxtLink to="/login" class="mt-auto text-center text-body font-bold text-brand-700">Back to sign in</NuxtLink>
    </div>
  </BmAuthLayout>
</template>
