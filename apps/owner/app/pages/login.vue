<script setup lang="ts">
import { Lock, Phone } from 'lucide-vue-next';
import { loginSchema } from '@endeshapay/validation';

definePageMeta({ layout: false, public: true, authPage: true });
useHead({ title: 'Sign in' });

const auth = useAuthStore();
const route = useRoute();
const remember = ref(true);
const form = useForm(loginSchema, { identifier: '', password: '', app: 'owner' });

async function onSubmit() {
  await form.submit(
    async (data) => {
      await auth.login(data.identifier, data.password, remember.value);
      const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/';
      await navigateTo(auth.mustChangePassword ? '/change-password' : redirect);
    },
    { toastOnError: false },
  );
}
</script>

<template>
  <BmAuthLayout tagline="Your fleet, every shilling accounted for.">
    <h1 class="text-[30px] font-extrabold tracking-tight text-ink">Welcome back</h1>
    <p class="mt-1.5 text-body text-ink-muted">Sign in to see today's collections and approvals.</p>

    <form class="mt-8 flex flex-col gap-5" novalidate @submit.prevent="onSubmit">
      <BmInput
        v-model="form.values.identifier"
        label="Phone number or email"
        placeholder="0712 345 678"
        :icon="Phone"
        autocomplete="username"
        inputmode="email"
        :error="form.errors.identifier"
        required
      />
      <BmInput
        v-model="form.values.password"
        type="password"
        label="Password"
        placeholder="Your password"
        :icon="Lock"
        autocomplete="current-password"
        :error="form.errors.password"
        required
      />
      <div class="flex items-center justify-between gap-3">
        <BmCheckbox v-model="remember" label="Keep me signed in" />
        <NuxtLink to="/forgot-password" class="inline-flex min-h-11 items-center text-small font-bold text-brand-700 hover:text-brand-900 dark:text-brand-300">Forgot password?</NuxtLink>
      </div>
      <p v-if="form.errors._form" class="rounded-control bg-danger-bg px-4 py-3 text-small font-semibold text-danger" role="alert">{{ form.errors._form }}</p>
      <BmButton type="submit" size="lg" block :loading="form.submitting.value">Sign in</BmButton>
    </form>

    <p class="mt-8 text-center text-body text-ink-muted">
      New to EndeshaPay?
      <NuxtLink to="/register" class="font-bold text-brand-700 hover:text-brand-900 dark:text-brand-300">Create your business account</NuxtLink>
    </p>
  </BmAuthLayout>
</template>
