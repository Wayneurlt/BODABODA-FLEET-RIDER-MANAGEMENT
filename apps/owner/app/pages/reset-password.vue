<script setup lang="ts">
import { CircleCheck, Lock } from 'lucide-vue-next';
import { resetPasswordSchema } from '@bodamanager/validation';

definePageMeta({ layout: false, public: true });
useHead({ title: 'Choose a new password' });

const route = useRoute();
const api = useApi();
const done = ref(false);
const form = useForm(resetPasswordSchema, { token: typeof route.query.token === 'string' ? route.query.token : '', newPassword: '' });

async function onSubmit() {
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
      <p v-if="!form.values.token" class="mt-6 rounded-control bg-danger-bg px-4 py-3 text-small font-semibold text-danger">This reset link is missing its code. Request a new one.</p>
      <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
        <BmInput v-model="form.values.newPassword" type="password" label="New password" hint="At least 8 characters with a number." :icon="Lock" autocomplete="new-password" :error="form.errors.newPassword || form.errors.token" required />
        <BmButton type="submit" size="lg" block :loading="form.submitting.value" :disabled="!form.values.token">Save password</BmButton>
        <NuxtLink to="/forgot-password" class="text-center text-small font-semibold text-brand-700 dark:text-brand-300">Request a new link</NuxtLink>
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
