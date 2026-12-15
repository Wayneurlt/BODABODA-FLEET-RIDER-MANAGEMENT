<script setup lang="ts">
import { LockKeyhole, Mail } from 'lucide-vue-next';
import { fieldErrors, loginSchema } from '@bodamanager/validation';

definePageMeta({ layout: false, public: true, authPage: true });
useHead({ title: 'Sign in' });

const auth = useAuthStore();
const route = useRoute();
const form = reactive({ identifier: '', password: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  formError.value = null;
  const parsed = loginSchema.safeParse({ ...form, app: 'admin' });
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    return;
  }
  errors.value = {};
  submitting.value = true;
  try {
    // Console sessions never persist past the browser session.
    await auth.login(form.identifier, form.password, false);
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/';
    await navigateTo(auth.mustChangePassword ? '/change-password' : redirect);
  } catch (e: any) {
    formError.value =
      e?.code === 'INVALID_CREDENTIALS'
        ? 'Email or password is incorrect, or this account has no console access.'
        : e?.code === 'RATE_LIMITED'
          ? 'Too many attempts. Wait a minute and try again.'
          : e?.message ?? 'Could not sign in.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="console" tagline="Organisations, plans and platform health, in one place.">
    <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <div>
        <h1 class="text-[1.875rem] font-extrabold tracking-tight">Welcome back</h1>
        <p class="mt-1 text-body text-ink-muted">Access is limited to BodaManager staff and is logged.</p>
      </div>
      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
      <BmInput v-model="form.identifier" label="Email" type="email" inputmode="email" autocomplete="username" :icon="Mail" :error="errors.identifier" />
      <BmInput v-model="form.password" label="Password" type="password" autocomplete="current-password" :icon="LockKeyhole" :error="errors.password" />
      <BmButton type="submit" size="lg" block :loading="submitting">Sign in</BmButton>
      <p class="text-small text-ink-faint">
        Forgot your password? Ask another super admin to reset it. Console accounts cannot self-reset.
      </p>
    </form>
  </BmAuthLayout>
</template>
