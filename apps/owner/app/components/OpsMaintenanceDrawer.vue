<script setup lang="ts">
import { Plus, Trash2 } from 'lucide-vue-next';
import { toCents, type MaintenanceRecordDto } from '@bodamanager/shared';
import { maintenanceRecordSchema } from '@bodamanager/validation';

const props = defineProps<{ motorbikeId?: string; scheduleId?: string | null; title?: string }>();
const emit = defineEmits<{ saved: [record: MaintenanceRecordDto] }>();
const open = defineModel<boolean>('open', { default: false });

const api = useApi();
const auth = useAuthStore();
const toast = useToast();
const lookups = useLookups();
const f = useFormat();
const today = computed(() => todayInTz(auth.timezone));

const blank = () => ({
  motorbikeId: props.motorbikeId ?? '',
  scheduleId: props.scheduleId ?? null,
  type: 'SERVICE' as const,
  status: 'COMPLETED' as const,
  title: props.title ?? '',
  description: '',
  serviceDate: today.value,
  odometerKm: '' as string | number,
  mechanicName: '',
  mechanicPhone: '',
  garage: '',
  labourCost: '',
  parts: [] as Array<{ name: string; quantity: number; unitCost: string }>,
});
const form = useForm(maintenanceRecordSchema, blank());

watch(open, (v) => {
  if (v) {
    form.reset(blank());
    void lookups.loadMotorbikes().catch(() => undefined);
  }
});

const parts = computed(() => form.values.parts as Array<{ name: string; quantity: number; unitCost: string }>);
function addPart() {
  parts.value.push({ name: '', quantity: 1, unitCost: '' });
}
function removePart(i: number) {
  parts.value.splice(i, 1);
}
const total = computed(() => {
  const labour = toCents(form.values.labourCost || '0');
  const p = parts.value.reduce((s, x) => s + toCents(x.unitCost || '0') * (Number(x.quantity) || 0), 0);
  return (labour + p) / 100;
});

async function save() {
  if (form.values.odometerKm === '') form.values.odometerKm = null;
  if (!form.values.labourCost) form.values.labourCost = '0';
  const res = await form.submit((data) => api.post<MaintenanceRecordDto>('/org/maintenance/records', data));
  if (res) {
    toast.success('Service logged', `${res.motorbike.registrationNumber} · ${res.title}${toCents(res.totalCost) > 0 ? ` · ${f.money(res.totalCost)} added to expenses` : ''}`);
    open.value = false;
    emit('saved', res);
  }
}
</script>

<template>
  <BmDrawer v-model:open="open" title="Log a service or repair" description="Costs above zero are added to expenses automatically.">
    <form id="ops-maintenance" class="flex flex-col gap-4" novalidate @submit.prevent="save">
      <BmSelect v-if="!motorbikeId" v-model="form.values.motorbikeId" label="Motorbike" placeholder="Choose a motorbike" :options="lookups.motorbikeOptions.value" :error="form.errors.motorbikeId" required />
      <BmInput v-model="form.values.title" label="What was done?" placeholder="e.g. 3,000 km service" :maxlength="120" :error="form.errors.title" required />
      <div class="grid gap-4 sm:grid-cols-2">
        <BmSelect v-model="form.values.type" label="Type" :options="maintenanceTypeOptions" :error="form.errors.type" />
        <BmSelect v-model="form.values.status" label="Status" :options="maintenanceStatusOptions" :error="form.errors.status" />
        <BmDateInput v-model="form.values.serviceDate" label="Date" :max="today" :error="form.errors.serviceDate" required />
        <BmInput v-model="(form.values as Record<string, any>).odometerKm" label="Odometer (km)" inputmode="numeric" placeholder="e.g. 12450" :error="form.errors.odometerKm" />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <BmInput v-model="form.values.garage" label="Garage (optional)" :error="form.errors.garage" />
        <BmInput v-model="form.values.mechanicName" label="Mechanic (optional)" :error="form.errors.mechanicName" />
        <BmInput v-model="form.values.mechanicPhone" label="Mechanic phone (optional)" type="tel" inputmode="tel" :error="form.errors.mechanicPhone" class="sm:col-span-2" />
      </div>

      <BmMoneyInput v-model="form.values.labourCost" label="Labour cost" :error="form.errors.labourCost" />

      <fieldset class="flex flex-col gap-3">
        <legend class="mb-2 text-small font-semibold text-ink">Parts</legend>
        <div v-for="(p, i) in parts" :key="i" class="flex flex-col gap-2 rounded-control bg-canvas p-3">
          <div class="flex items-center gap-2">
            <BmInput v-model="p.name" class="flex-1" placeholder="Part name" :aria-label="`Part ${i + 1} name`" :error="form.errors[`parts.${i}.name`]" />
            <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-ink-faint hover:bg-field hover:text-danger" :aria-label="`Remove part ${i + 1}`" @click="removePart(i)">
              <Trash2 :size="18" />
            </button>
          </div>
          <div class="grid grid-cols-[5.5rem_1fr] gap-2">
            <BmInput v-model="p.quantity" inputmode="numeric" placeholder="Qty" :aria-label="`Part ${i + 1} quantity`" />
            <BmMoneyInput v-model="p.unitCost" placeholder="Unit cost" :error="form.errors[`parts.${i}.unitCost`]" />
          </div>
        </div>
        <BmButton variant="outline" :icon="Plus" @click="addPart">Add a part</BmButton>
      </fieldset>

      <p class="flex items-center justify-between rounded-control bg-brand-50 px-4 py-3 text-body font-semibold text-ink dark:bg-brand-950">Total cost <BmMoney :value="String(total)" class="font-bold" /></p>
      <BmTextarea v-model="form.values.description" label="Notes (optional)" :rows="2" :error="form.errors.description" />
      <p v-if="form.errors._form" class="text-small font-semibold text-danger">{{ form.errors._form }}</p>
    </form>
    <template #footer>
      <BmButton variant="secondary" @click="open = false">Cancel</BmButton>
      <BmButton type="submit" form="ops-maintenance" :loading="form.submitting.value">Save</BmButton>
    </template>
  </BmDrawer>
</template>
