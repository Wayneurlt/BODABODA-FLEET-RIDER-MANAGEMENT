<script setup lang="ts">
import { KeyRound, Lock } from 'lucide-vue-next';
import { changePasswordSchema } from '@bodamanager/validation';

definePageMeta({ layout: false });
useHead({ title: 'Change password' });

const auth = useAuthStore();
const toast = useToast();
const forced = computed(() => auth.mustChangePassword);
const form = useForm(changePasswordSchema, { currentPassword: '', newPassword: '' });

async function onSubmit() {
  await form.submit(async (data) => {
    await auth.changePassword(data.currentPassword, data.newPassword);
    toast.success('Password changed', 'Other devices have been signed out.');
    await navigateTo('/');
  });
}
</script>

<template>
  <BmAuthLayout tagline="Keep your business account safe.">
    <span class="mb-5 flex size-12 items-center justify-center rounded-full bg-brand-100 text-brand-700"><KeyRound :size="22" /></span>
    <h1 class="text-[30px] font-extrabold tracking-tight text-ink">{{ forced ? 'Set your own password' : 'Change password' }}</h1>
    <p class="mt-1.5 text-body text-ink-muted">
      {{ forced ? 'You signed in with a temporary password. Choose a new one to continue.' : 'Changing your password signs you out on other devices.' }}
    </p>
    <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
      <BmInput v-model="form.values.currentPassword" type="password" :label="forced ? 'Temporary password' : 'Current password'" :icon="Lock" autocomplete="current-password" :error="form.errors.currentPassword" required />
      <BmInput v-model="form.values.newPassword" type="password" label="New password" hint="At least 8 characters with a number." :icon="Lock" autocomplete="new-password" :error="form.errors.newPassword" required />
      <BmButton type="submit" size="lg" block :loading="form.submitting.value">Save new password</BmButton>
      <div class="flex justify-between text-small font-semibold">
        <NuxtLink v-if="!forced" to="/" class="text-ink-muted hover:text-ink">Cancel</NuxtLink>
        <button type="button" class="ml-auto text-ink-muted hover:text-ink" @click="auth.logout()">Sign out</button>
      </div>
    </form>
  </BmAuthLayout>
</template>
