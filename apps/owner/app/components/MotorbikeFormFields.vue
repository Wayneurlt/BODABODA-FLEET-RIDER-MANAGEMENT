<script setup lang="ts">
/** Motorbike fields, shared by "Add motorbike" and "Edit motorbike". Single column on phones. */
defineProps<{ values: Record<string, any>; errors: Record<string, string> }>();
const today = todayInTz(useAuthStore().timezone);
</script>

<template>
  <div class="flex flex-col gap-6">
    <fieldset class="flex flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">The bike</legend>
      <BmInput v-model="values.registrationNumber" label="Number plate" placeholder="KMEA 123B" autocomplete="off" :error="errors.registrationNumber" required class="[&_input]:uppercase" />
      <div class="grid grid-cols-2 gap-4">
        <BmInput v-model="values.make" label="Make" placeholder="e.g. Boxer" :error="errors.make" required />
        <BmInput v-model="values.model" label="Model" placeholder="e.g. BM 150" :error="errors.model" required />
      </div>
      <div class="grid grid-cols-2 gap-4">
        <BmInput v-model="values.year" label="Year" type="number" inputmode="numeric" :error="errors.year" />
        <BmInput v-model="values.colour" label="Colour" :error="errors.colour" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmSelect v-model="values.condition" label="Condition" :options="conditionOptions" :error="errors.condition" />
        <BmInput v-model="values.odometerKm" label="Odometer (km)" type="number" inputmode="numeric" :error="errors.odometerKm" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="values.chassisNumber" label="Chassis number" :error="errors.chassisNumber" />
        <BmInput v-model="values.engineNumber" label="Engine number" :error="errors.engineNumber" />
      </div>
    </fieldset>

    <fieldset class="flex flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">Purchase</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmDateInput v-model="values.purchaseDate" label="Bought on" :max="today" :error="errors.purchaseDate" />
        <BmMoneyInput v-model="values.purchasePrice" label="Price" :error="errors.purchasePrice" />
      </div>
    </fieldset>

    <fieldset class="flex flex-col gap-4">
      <legend class="mb-3 text-h3 font-bold text-ink">Insurance and inspection</legend>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="values.insuranceProvider" label="Insurer" :error="errors.insuranceProvider" />
        <BmInput v-model="values.insurancePolicyNumber" label="Policy number" :error="errors.insurancePolicyNumber" />
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <BmDateInput v-model="values.insuranceExpiry" label="Insurance expires" :error="errors.insuranceExpiry" />
        <BmDateInput v-model="values.inspectionExpiry" label="Inspection expires" :error="errors.inspectionExpiry" />
      </div>
    </fieldset>

    <BmTextarea v-model="values.notes" label="Notes (optional)" :rows="3" :error="errors.notes" />
  </div>
</template>
