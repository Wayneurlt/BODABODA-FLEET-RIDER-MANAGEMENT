<script setup lang="ts">
import { LockKeyhole, Phone } from 'lucide-vue-next';
import { loginSchema, fieldErrors } from '@endeshapay/validation';

definePageMeta({ layout: 'auth', public: true, authPage: true });
useHead({ title: 'Sign in · EndeshaPay Rider' });

const auth = useAuthStore();
const route = useRoute();
const online = useOnline();

const form = reactive({ identifier: '', password: '' });
const keep = ref(true);
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

// Filled in from the boss's "get the app" link (/get?phone=…), which also remembers it on this phone.
onMounted(() => {
  let saved = '';
  try {
    saved = localStorage.getItem('bm.rider.phone') ?? '';
  } catch {}
  const fromLink = typeof route.query.phone === 'string' ? route.query.phone.replace(/[^\d+]/g, '').slice(0, 16) : '';
  if (!form.identifier) form.identifier = fromLink || saved;
});

async function submit() {
  formError.value = null;
  const parsed = loginSchema.safeParse({ ...form, app: 'rider' });
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    return;
  }
  errors.value = {};
  submitting.value = true;
  try {
    await auth.login(form.identifier, form.password, keep.value);
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/';
    await navigateTo(auth.user?.mustChangePassword ? '/change-password' : redirect);
  } catch (e: any) {
    formError.value =
      e?.code === 'INVALID_CREDENTIALS'
        ? 'That phone number and password do not match. Check them and try again.'
        : e?.code === 'ACCOUNT_DISABLED'
          ? 'Your account is switched off. Please talk to your boss.'
          : e?.code === 'RATE_LIMITED'
            ? 'Too many tries. Wait a minute, then try again.'
            : e?.message ?? 'Could not sign in. Check your connection and try again.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="rider">
    <form class="flex flex-1 flex-col gap-5" novalidate @submit.prevent="submit">
      <h1 class="text-[1.875rem] font-extrabold tracking-tight">Welcome back</h1>

      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body font-medium text-danger">
        {{ formError }}
      </p>

      <BmInput size="lg"
        v-model="form.identifier"
        label="Phone number"
        type="tel"
        inputmode="tel"
        autocomplete="username"
        placeholder="0712 345 678"
        :error="errors.identifier"
      >
        <template #leading><Phone class="size-5" aria-hidden="true" /></template>
      </BmInput>

      <BmInput size="lg"
        v-model="form.password"
        label="Password"
        type="password"
        autocomplete="current-password"
        placeholder="Your password"
        :error="errors.password"
      >
        <template #leading><LockKeyhole class="size-5" aria-hidden="true" /></template>      </BmInput>

      <div class="flex items-center justify-between gap-3">
        <BmCheckbox v-model="keep" label="Keep me signed in" />
        <NuxtLink to="/forgot-password" class="inline-flex min-h-11 items-center text-body font-bold text-brand-700 hover:underline">Forgot password?</NuxtLink>
      </div>

      <BmButton type="submit" variant="primary" size="lg" block :loading="submitting" :disabled="!online">
        Sign in
      </BmButton>
      <p v-if="!online" class="text-center text-small text-ink-muted">Connect to the internet to sign in.</p>

      <p class="mt-auto pt-6 text-center text-body text-ink-muted">
        No account yet? Your boss creates it for you and gives you a password.
      </p>
    </form>
  </BmAuthLayout>
</template>
