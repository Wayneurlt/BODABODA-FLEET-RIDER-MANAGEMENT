<script setup lang="ts">
import { Building2, Lock, Mail, Phone, UserRound } from 'lucide-vue-next';
import type { AuthResponse } from '@bodamanager/shared';
import { registerOwnerSchema } from '@bodamanager/validation';

definePageMeta({ layout: false, public: true, authPage: true });
useHead({ title: 'Create your account' });

const auth = useAuthStore();
const api = useApi();
const form = useForm(registerOwnerSchema, { fullName: '', phone: '', email: '', password: '', organizationName: '' });

async function onSubmit() {
  await form.submit(
    async (data) => {
      await api.post<AuthResponse>('/auth/register-owner', data);
      await auth.login(data.phone, data.password, true);
      useToast().success('Welcome to BodaManager', 'Your 14-day free trial has started.');
      await navigateTo('/');
    },
    { toastOnError: false },
  );
}
</script>

<template>
  <BmAuthLayout tagline="Run your boda business from one place." eyebrow="14-day free trial">
    <h1 class="text-[30px] font-extrabold tracking-tight text-ink">Create your account</h1>
    <p class="mt-1.5 text-body text-ink-muted">Register your business. You can add bikes and riders straight after.</p>

    <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
      <BmInput v-model="form.values.organizationName" label="Business name" placeholder="e.g. Kariuki Boda Ventures" :icon="Building2" :error="form.errors.organizationName" required />
      <BmInput v-model="form.values.fullName" label="Your full name" placeholder="e.g. Grace Wanjiru" :icon="UserRound" autocomplete="name" :error="form.errors.fullName" required />
      <div class="grid gap-5 sm:grid-cols-2">
        <BmInput v-model="form.values.phone" label="Phone number" placeholder="0712 345 678" :icon="Phone" type="tel" inputmode="tel" autocomplete="tel" :error="form.errors.phone" required />
        <BmInput v-model="form.values.email" label="Email (optional)" placeholder="you@example.com" :icon="Mail" type="email" autocomplete="email" :error="form.errors.email" />
      </div>
      <BmInput
        v-model="form.values.password"
        type="password"
        label="Password"
        placeholder="At least 8 characters"
        hint="Use letters and at least one number."
        :icon="Lock"
        autocomplete="new-password"
        :error="form.errors.password"
        required
      />
      <p v-if="form.errors._form" class="rounded-control bg-danger-bg px-4 py-3 text-small font-semibold text-danger" role="alert">{{ form.errors._form }}</p>
      <BmButton type="submit" size="lg" block :loading="form.submitting.value">Create account</BmButton>
      <p class="text-center text-small text-ink-faint">By creating an account you agree to handle rider data in line with Kenya's Data Protection Act, 2019.</p>
    </form>

    <p class="mt-6 text-center text-body text-ink-muted">
      Already have an account?
      <NuxtLink to="/login" class="font-bold text-brand-700 hover:text-brand-900 dark:text-brand-300">Sign in</NuxtLink>
    </p>
  </BmAuthLayout>
</template>
