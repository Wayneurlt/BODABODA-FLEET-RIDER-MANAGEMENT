<script setup lang="ts">
import { ShieldCheck } from 'lucide-vue-next';
import { changePasswordSchema, fieldErrors } from '@bodamanager/validation';

definePageMeta({ layout: 'auth' });
useHead({ title: 'Set your password · BodaManager Rider' });

const auth = useAuthStore();
const toast = useToast();
const firstLogin = computed(() => !!auth.user?.mustChangePassword);

const form = reactive({ currentPassword: '', newPassword: '', confirm: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const submitting = ref(false);

async function submit() {
  formError.value = null;
  const parsed = changePasswordSchema.safeParse({ currentPassword: form.currentPassword, newPassword: form.newPassword });
  const errs = parsed.success ? {} : fieldErrors(parsed.error);
  if (form.confirm !== form.newPassword) errs.confirm = 'The two passwords do not match';
  errors.value = errs;
  if (!parsed.success || errs.confirm) return;
  submitting.value = true;
  try {
    await auth.changePassword(form.currentPassword, form.newPassword);
    toast.success('Your new password is saved.');
    await navigateTo('/');
  } catch (e: any) {
    formError.value =
      e?.code === 'INVALID_CREDENTIALS' ? 'The current password is wrong.' : e?.message ?? 'Could not change your password.';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <BmAuthLayout tone="rider" compact :tagline="firstLogin ? 'Karibu! One quick step first.' : 'Keep your account safe.'">
    <form class="flex flex-1 flex-col gap-5" novalidate @submit.prevent="submit">
      <div class="flex items-start gap-3">
        <ShieldCheck class="mt-1 size-7 shrink-0 text-brand-600" aria-hidden="true" />
        <div>
          <h1 class="text-h1 font-extrabold tracking-tight">{{ firstLogin ? 'Make your own password' : 'Change password' }}</h1>
          <p class="mt-1 text-body text-ink-muted">
            {{
              firstLogin
                ? 'Your boss gave you a temporary password. Choose a new one that only you know.'
                : 'Use a password you do not use anywhere else.'
            }}
          </p>
        </div>
      </div>
      <p v-if="formError" role="alert" class="rounded-control bg-danger-bg px-4 py-3 text-body text-danger">{{ formError }}</p>
      <BmInput size="lg"
        v-model="form.currentPassword"
        :label="firstLogin ? 'Temporary password' : 'Current password'"
        type="password"
        autocomplete="current-password"
        :error="errors.currentPassword"
      />
      <BmInput size="lg"
        v-model="form.newPassword"
        label="New password"
        type="password"
        autocomplete="new-password"
        hint="At least 8 characters, with a letter and a number"
        :error="errors.newPassword"
      />
      <BmInput size="lg" v-model="form.confirm" label="Type it again" type="password" autocomplete="new-password" :error="errors.confirm" />
      <BmButton type="submit" variant="primary" size="lg" block :loading="submitting">Save password</BmButton>
      <NuxtLink v-if="!firstLogin" to="/profile" class="text-center text-body font-bold text-brand-700">Cancel</NuxtLink>
    </form>
  </BmAuthLayout>
</template>
