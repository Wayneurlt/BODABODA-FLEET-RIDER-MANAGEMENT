<script setup lang="ts">
import { resetPasswordSchema, fieldErrors } from '@endeshapay/validation';

definePageMeta({ layout: 'auth', public: true });
useHead({ title: 'Reset password · EndeshaPay Rider' });

const route = useRoute();
const api = useApi();
const toast = useToast();
const q = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '');

/** An e-mailed link carries a token; otherwise the rider types the code from the SMS. */
const token = q('token');
const sent = q('sent') === '1';
const form = reactive({ identifier: q('phone'), code: '', newPassword: '', confirm: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  formError.value = null;
  const input = token
    ? { token, newPassword: form.newPassword }
    : { identifier: form.identifier, code: form.code.replace(/\D/g, ''), newPassword: form.newPassword };
  const parsed = resetPasswordSchema.safeParse(input);
  const errs = parsed.success ? {} : fieldErrors(parsed.error);
  if (form.confirm !== form.newPassword) errs.confirm = 'The two passwords do not match';
  errors.value = errs;
  if (!parsed.success || errs.confirm) return;
  submitting.value = true;
  try {
    await api.post('/auth/reset-password', parsed.data);
    toast.success('Password changed. Sign in with your new password.');
    await navigateTo(form.identifier ? { path: '/login', query: { phone: form.identifier } } : '/login');
  } catch (e: any) {
    const fields = (e?.fields ?? {}) as Record<string, string>;
    if (fields.code || fields.identifier) errors.value = fields;
    else formError.value = e?.message ?? 'This code is not valid any more. Ask for a new one.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="rider" compact tagline="Choose a new password.">
    <form class="flex flex-1 flex-col gap-5" novalidate @submit.prevent="submit">
      <h1 class="text-h1 font-extrabold tracking-tight">New password</h1>
      <p v-if="sent && !token" role="status" class="rounded-card bg-brand-50 p-4 text-body-lg">
        If this number has an account, an SMS with a 6-digit code is on its way. It can take a minute.
      </p>
      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>

      <template v-if="!token">
        <BmInput v-model="form.identifier" size="lg" label="Your phone number" type="tel" inputmode="tel" autocomplete="username" placeholder="0712 345 678" :error="errors.identifier" />
        <BmInput
          v-model="form.code"
          size="lg"
          label="Code from the SMS"
          inputmode="numeric"
          autocomplete="one-time-code"
          :maxlength="7"
          placeholder="6 digits"
          :error="errors.code"
        />
      </template>
      <p v-else-if="errors.token" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ errors.token }}</p>

      <BmInput
        v-model="form.newPassword"
        size="lg"
        label="New password"
        type="password"
        autocomplete="new-password"
        hint="At least 8 characters, with a letter and a number"
        :error="errors.newPassword"
      />
      <BmInput v-model="form.confirm" size="lg" label="Type it again" type="password" autocomplete="new-password" :error="errors.confirm" />
      <BmButton type="submit" variant="primary" size="lg" block :loading="submitting">Save new password</BmButton>
      <NuxtLink :to="form.identifier ? { path: '/forgot-password', query: { phone: form.identifier } } : '/forgot-password'" class="text-center text-body font-bold text-brand-700">
        Send a new code
      </NuxtLink>
      <NuxtLink to="/login" class="mt-auto text-center text-body font-bold text-brand-700">Back to sign in</NuxtLink>
    </form>
  </BmAuthLayout>
</template>
