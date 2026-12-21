<script setup lang="ts">
import { IdCard, Mail, MapPin, Phone, UserRound } from 'lucide-vue-next';

/** Rider profile fields, shared by "Add rider" and "Edit rider". Single column on phones. */
defineProps<{ values: Record<string, any>; errors: Record<string, string>; showLoginToggle?: boolean; hideNationalId?: boolean }>();
const today = todayInTz(useAuthStore().timezone);
</script>

<template>
  <div class="flex flex-col gap-6">
    <fieldset class="flex flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">Personal details</legend>
      <BmInput v-model="values.fullName" label="Full name" autocomplete="name" :icon="UserRound" :error="errors.fullName" required />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="values.phone" label="Phone number" type="tel" inputmode="tel" autocomplete="tel" placeholder="0712 345 678" :icon="Phone" :error="errors.phone" required />
        <BmInput v-model="values.email" label="Email (optional)" type="email" inputmode="email" :icon="Mail" :error="errors.email" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-if="!hideNationalId" v-model="values.nationalId" label="National ID number" inputmode="numeric" :icon="IdCard" :error="errors.nationalId" required />
        <BmDateInput v-model="values.dateOfBirth" label="Date of birth (optional)" :max="today" :error="errors.dateOfBirth" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="values.residentialArea" label="Where they live (optional)" placeholder="e.g. Kayole" :icon="MapPin" :error="errors.residentialArea" />
        <BmDateInput v-model="values.employedOn" label="Started riding for you" :max="today" :error="errors.employedOn" required />
      </div>
    </fieldset>

    <fieldset class="flex flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">Emergency contact</legend>
      <BmInput v-model="values.emergencyContactName" label="Name" :error="errors.emergencyContactName" required />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="values.emergencyContactPhone" label="Phone" type="tel" inputmode="tel" :error="errors.emergencyContactPhone" required />
        <BmInput v-model="values.emergencyContactRelation" label="Relationship (optional)" placeholder="e.g. Wife, Brother" :error="errors.emergencyContactRelation" />
      </div>
    </fieldset>

    <details class="group rounded-card border border-line p-4 [&_summary::-webkit-details-marker]:hidden" :open="!!(values.licenceNumber || values.notes || errors.licenceNumber || errors.licenceExpiry || errors.notes)">
      <summary class="cursor-pointer list-none text-body font-bold text-brand-700 dark:text-brand-300">
        <span class="group-open:hidden">+ Add licence and notes (optional)</span><span class="hidden group-open:inline">Licence and notes</span>
      </summary>
      <div class="mt-4 flex flex-col gap-5">
    <fieldset class="flex min-w-0 flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">Driving licence</legend>
      <div class="grid gap-4 sm:grid-cols-3">
        <BmInput v-model="values.licenceNumber" label="Licence number" :error="errors.licenceNumber" />
        <BmInput v-model="values.licenceClass" label="Class" placeholder="e.g. A2" :error="errors.licenceClass" />
        <BmDateInput v-model="values.licenceExpiry" label="Expires on" :error="errors.licenceExpiry" />
      </div>
    </fieldset>

    <BmTextarea v-model="values.notes" label="Notes (optional)" :rows="3" :error="errors.notes" />
      </div>
    </details>

    <div v-if="showLoginToggle" class="rounded-card border border-line bg-canvas p-4">
      <BmCheckbox v-model="values.createLogin" label="Create a Rider app login now" description="They'll declare payments and apply for leave from their phone. You'll see a temporary password once." />
    </div>
  </div>
</template>
