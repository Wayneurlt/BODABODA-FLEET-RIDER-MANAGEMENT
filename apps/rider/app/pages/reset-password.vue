<script setup lang="ts">
import { resetPasswordSchema, fieldErrors } from '@bodamanager/validation';

definePageMeta({ layout: 'auth', public: true });
useHead({ title: 'Reset password · BodaManager Rider' });

const route = useRoute();
const api = useApi();
const toast = useToast();

const form = reactive({ token: typeof route.query.token === 'string' ? route.query.token : '', newPassword: '', confirm: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  formError.value = null;
  const parsed = resetPasswordSchema.safeParse({ token: form.token, newPassword: form.newPassword });
  const errs = parsed.success ? {} : fieldErrors(parsed.error);
  if (form.confirm !== form.newPassword) errs.confirm = 'The two passwords do not match';
  errors.value = errs;
  if (!parsed.success || errs.confirm) return;
  submitting.value = true;
  try {
    await api.post('/auth/reset-password', parsed.data);
    toast.success('Password changed. Sign in with your new password.');
    await navigateTo('/login');
  } catch (e: any) {
    formError.value = e?.message ?? 'This code is not valid any more. Ask for a new one.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="rider" compact tagline="Choose a new password.">
    <form class="flex flex-1 flex-col gap-5" novalidate @submit.prevent="submit">
      <h1 class="text-h1 font-extrabold tracking-tight">New password</h1>
      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
      <BmInput size="lg" v-model="form.token" label="Reset code" autocomplete="one-time-code" :error="errors.token" />
      <BmInput size="lg"
        v-model="form.newPassword"
        label="New password"
        type="password"
        autocomplete="new-password"
        hint="At least 8 characters, with a letter and a number"
        :error="errors.newPassword"
      />
      <BmInput size="lg" v-model="form.confirm" label="Type it again" type="password" autocomplete="new-password" :error="errors.confirm" />
      <BmButton type="submit" variant="primary" size="lg" block :loading="submitting">Save new password</BmButton>
      <NuxtLink to="/login" class="mt-auto text-center text-body font-bold text-brand-700">Back to sign in</NuxtLink>
    </form>
  </BmAuthLayout>
</template>
