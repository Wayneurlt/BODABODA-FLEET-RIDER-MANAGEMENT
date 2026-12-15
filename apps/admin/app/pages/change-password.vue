<script setup lang="ts">
import { changePasswordSchema, fieldErrors } from '@bodamanager/validation';

definePageMeta({ layout: false });
useHead({ title: 'Change password' });

const auth = useAuthStore();
const toast = useToast();
const form = reactive({ currentPassword: '', newPassword: '', confirm: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  formError.value = null;
  const parsed = changePasswordSchema.safeParse({ currentPassword: form.currentPassword, newPassword: form.newPassword });
  const errs = parsed.success ? {} : fieldErrors(parsed.error);
  if (form.confirm !== form.newPassword) errs.confirm = 'Passwords do not match';
  errors.value = errs;
  if (!parsed.success || errs.confirm) return;
  submitting.value = true;
  try {
    await auth.changePassword(form.currentPassword, form.newPassword);
    toast.success('Password changed', 'Other sessions were signed out.');
    await navigateTo('/');
  } catch (e: any) {
    formError.value = e?.code === 'INVALID_CREDENTIALS' ? 'Current password is incorrect.' : e?.message ?? 'Could not change password.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="console" :tagline="auth.mustChangePassword ? 'Set a personal password before continuing.' : 'Change your console password.'">
    <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <h1 class="text-h1 font-bold">{{ auth.mustChangePassword ? 'Set your password' : 'Change password' }}</h1>
      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
      <BmInput v-model="form.currentPassword" label="Current password" type="password" autocomplete="current-password" :error="errors.currentPassword" />
      <BmInput v-model="form.newPassword" label="New password" type="password" autocomplete="new-password" hint="At least 8 characters with a letter and a number" :error="errors.newPassword" />
      <BmInput v-model="form.confirm" label="Confirm new password" type="password" autocomplete="new-password" :error="errors.confirm" />
      <div class="flex gap-3">
        <BmButton v-if="!auth.mustChangePassword" variant="secondary" size="lg" to="/">Cancel</BmButton>
        <BmButton type="submit" size="lg" block :loading="submitting">Save password</BmButton>
      </div>
    </form>
  </BmAuthLayout>
</template>
