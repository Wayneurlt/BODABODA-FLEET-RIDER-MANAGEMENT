<script setup lang="ts">
import type { ExpenseDto } from '@bodamanager/shared';
import { expenseSchema } from '@bodamanager/validation';

const props = defineProps<{ motorbikeId?: string }>();
const emit = defineEmits<{ saved: [expense: ExpenseDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const f = useFormat();
const today = computed(() => todayInTz(auth.timezone));
const blank = () => ({ motorbikeId: props.motorbikeId ?? '', category: 'FUEL' as const, description: '', amount: '', expenseDate: today.value });
const form = useForm(expenseSchema, blank());

watch(open, (v) => {
  if (v) {
    form.reset(blank());
    void lookups.loadMotorbikes().catch(() => undefined);
  }
});

async function save() {
  if (form.values.motorbikeId === '') form.values.motorbikeId = null;
  const res = await form.submit((data) => api.post<ExpenseDto>('/org/expenses', data));
  if (res) {
    toast.success('Expense recorded', `${f.money(res.amount)} · ${humanise(res.category)}`);
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmModal v-model:open="open" title="Record an expense" description="Money spent on the business: fuel, parking, spares, insurance.">
    <form id="ops-expense" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <BmMoneyInput v-model="form.values.amount" label="Amount" :error="form.errors.amount" required />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmSelect v-model="form.values.category" label="Category" :options="expenseCategoryOptions" :error="form.errors.category" required />
        <BmDateInput v-model="form.values.expenseDate" label="Date" :max="today" :error="form.errors.expenseDate" required />
      </div>
      <BmInput v-model="form.values.description" label="What was it for?" placeholder="e.g. Brake pads, KMEA 123B" :maxlength="200" :error="form.errors.description" required />
      <BmSelect
        v-if="!motorbikeId"
        v-model="form.values.motorbikeId"
        label="Motorbike (optional)"
        :options="[{ label: 'Not for a specific bike', value: '' }, ...lookups.motorbikeOptions.value]"
        :error="form.errors.motorbikeId"
      />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="ops-expense" :loading="form.submitting.value">Save expense</BmButton>
    </template>
  </BmModal>
</template>
