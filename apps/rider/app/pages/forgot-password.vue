<script setup lang="ts">
import { Phone, UserRoundCheck } from 'lucide-vue-next';
import { forgotPasswordSchema, fieldErrors } from '@bodamanager/validation';

definePageMeta({ layout: 'auth', public: true, authPage: true });
useHead({ title: 'Forgot password · BodaManager Rider' });

const api = useApi();
const identifier = ref('');
const error = ref<string | undefined>();
const sent = ref(false);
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
    /* Always show the same message: we never reveal whether an account exists. */
  } finally {
    submitting.value = false;
    sent.value = true;
  }
}
</script>

<template>
  <BmAuthLayout tone="rider" compact tagline="Let's get you back in.">
    <div class="flex flex-1 flex-col gap-5">
      <h1 class="text-h1 font-extrabold tracking-tight">Forgot your password?</h1>

      <div class="flex gap-3 rounded-card bg-brand-50 p-4">
        <UserRoundCheck class="mt-0.5 size-6 shrink-0 text-brand-700" aria-hidden="true" />
        <p class="text-body-lg">
          <strong>Fastest way:</strong> ask your boss to reset it. They can give you a new password from their dashboard
          in a few seconds.
        </p>
      </div>

      <template v-if="!sent">
        <p class="text-body text-ink-muted">Or request a reset code for your phone number:</p>
        <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
          <BmInput size="lg"
            v-model="identifier"
            label="Phone number"
            type="tel"
            inputmode="tel"
            autocomplete="username"
            placeholder="0712 345 678"
            :error="error"
          >
            <template #leading><Phone class="size-5" aria-hidden="true" /></template>
          </BmInput>
          <BmButton type="submit" variant="primary" size="lg" block :loading="submitting">Send reset code</BmButton>
        </form>
      </template>
      <div v-else role="status" class="rounded-card border border-line bg-surface p-5">
        <p class="text-body-lg font-semibold">Request received</p>
        <p class="mt-1 text-body text-ink-muted">
          If this number has an account, a reset code is on its way. When you have it, enter it on the next screen.
        </p>
        <BmButton to="/reset-password" variant="secondary" size="lg" block class="mt-4">I have a code</BmButton>
      </div>

      <NuxtLink to="/login" class="mt-auto text-center text-body font-bold text-brand-700">Back to sign in</NuxtLink>
    </div>
  </BmAuthLayout>
</template>
