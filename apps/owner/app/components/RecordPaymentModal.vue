<script setup lang="ts">
import type { PaymentDetail } from '@bodamanager/shared';
import { recordPaymentSchema } from '@bodamanager/validation';

const props = defineProps<{ riderId?: string }>();
const emit = defineEmits<{ saved: [payment: PaymentDetail] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const today = computed(() => todayInTz(auth.timezone));
const form = useForm(recordPaymentSchema, { riderId: props.riderId ?? '', amount: '', method: 'CASH', transactionReference: '', note: '', paidOn: today.value });

watch(open, (v) => {
  if (v) {
    form.reset({ riderId: props.riderId ?? '', amount: '', method: 'CASH', transactionReference: '', note: '', paidOn: today.value });
    void lookups.loadRiders();
  }
});

async function save() {
  const res = await form.submit((data) => api.post<PaymentDetail>('/org/payments', data, { headers: { 'Idempotency-Key': crypto.randomUUID() } }));
  if (res) {
    toast.success('Payment recorded', `${useFormat().money(res.amount)} from ${res.rider.fullName}${res.receiptNumber ? ` · ${res.receiptNumber}` : ''}`);
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmModal v-model:open="open" title="Record a payment" description="For money you received directly, e.g. cash handed to you. It's approved immediately and allocated to the rider's oldest dues.">
    <form id="record-payment" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <BmSelect v-if="!riderId" v-model="form.values.riderId" label="Rider" placeholder="Choose a rider" :options="lookups.activeRiderOptions.value" :error="form.errors.riderId" required />
      <BmMoneyInput v-model="form.values.amount" label="Amount received" :error="form.errors.amount" required />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmSelect v-model="form.values.method" label="Method" :options="methodOptions" :error="form.errors.method" />
        <BmDateInput v-model="form.values.paidOn" label="Received on" :max="today" :error="form.errors.paidOn" />
      </div>
      <BmInput v-if="form.values.method !== 'CASH'" v-model="form.values.transactionReference" label="Transaction reference" placeholder="e.g. SGK7H2LQ4P" :error="form.errors.transactionReference" />
      <BmTextarea v-model="form.values.note" label="Note (optional)" :rows="2" :error="form.errors.note" />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="record-payment" :loading="form.submitting.value">Record payment</BmButton>
    </template>
  </BmModal>
</template>
