<script setup lang="ts">
import { CircleCheck, KeyRound, Lock, Phone } from 'lucide-vue-next';
import { resetPasswordSchema } from '@endeshapay/validation';

definePageMeta({ layout: false, public: true });
useHead({ title: 'Choose a new password' });

const route = useRoute();
const api = useApi();
const q = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '');

/** From an e-mailed link the token is in the address; otherwise the code from the SMS is typed in. */
const token = q('token');
const sent = q('sent') === '1';
const done = ref(false);
const form = useForm(resetPasswordSchema, token ? { token, newPassword: '' } : { identifier: q('identifier'), code: '', newPassword: '' });

async function onSubmit() {
  if (!token) form.values.code = String(form.values.code ?? '').replace(/\D/g, '');
  await form.submit(async (data) => {
    await api.post('/auth/reset-password', data);
    done.value = true;
  });
}
</script>

<template>
  <BmAuthLayout tagline="Choose a new password and you're back in.">
    <template v-if="!done">
      <h1 class="text-[30px] font-extrabold tracking-tight text-ink">Choose a new password</h1>
      <p class="mt-1.5 text-body text-ink-muted">You'll be signed out on other devices.</p>
      <p v-if="sent && !token" role="status" class="mt-6 rounded-control bg-brand-50 px-4 py-3 text-small font-semibold text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">
        If this number has an account, an SMS with a 6-digit code is on its way. If your account has an email, check that too.
      </p>
      <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
        <template v-if="!token">
          <BmInput v-model="form.values.identifier" label="Phone number or email" placeholder="0712 345 678" :icon="Phone" autocomplete="username" :error="form.errors.identifier" required />
          <BmInput
            v-model="form.values.code"
            label="Code from the SMS"
            placeholder="6 digits"
            inputmode="numeric"
            :maxlength="7"
            :icon="KeyRound"
            autocomplete="one-time-code"
            :error="form.errors.code"
            required
          />
        </template>
        <BmInput
          v-model="form.values.newPassword"
          type="password"
          label="New password"
          hint="At least 8 characters with a number."
          :icon="Lock"
          autocomplete="new-password"
          :error="form.errors.newPassword || form.errors.token"
          required
        />
        <BmButton type="submit" size="lg" block :loading="form.submitting.value">Save password</BmButton>
        <NuxtLink to="/forgot-password" class="text-center text-small font-semibold text-brand-700 dark:text-brand-300">{{ token ? 'Request a new link' : 'Send a new code' }}</NuxtLink>
      </form>
    </template>
    <div v-else class="flex flex-col items-start gap-4">
      <span class="flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-700"><CircleCheck :size="26" /></span>
      <h1 class="text-[28px] font-extrabold tracking-tight text-ink">Password updated</h1>
      <p class="text-body text-ink-muted">Sign in with your new password.</p>
      <BmButton to="/login">Sign in</BmButton>
    </div>
  </BmAuthLayout>
</template>
