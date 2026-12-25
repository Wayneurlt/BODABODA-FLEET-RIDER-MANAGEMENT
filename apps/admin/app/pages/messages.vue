<script setup lang="ts">
import { CircleAlert, CircleCheck, Mail, MessageSquareText, Send, Smartphone } from 'lucide-vue-next';
import type { MessagingStatusDto, OutboundMessageDto } from '@endeshapay/shared';

useHead({ title: 'Texts & emails' });

const api = useApi();
const fmt = useFormat();
const t = useAdminText();
const toast = useToast();

const status = useApiQuery(() => api.get<MessagingStatusDto>('/admin/messaging/status'));
const filters = reactive({ channel: '', status: '' });
const list = useAdminList<OutboundMessageDto>('/admin/messaging/messages', filters, 25);

const purposeLabel: Record<string, string> = {
  PASSWORD_RESET: 'Password reset',
  RIDER_LOGIN: 'Rider login',
  PAYMENT_REMINDER: 'Payment reminder',
  WELCOME: 'Welcome',
  TEST: 'Test',
};
const statusTone: Record<string, 'success' | 'danger' | 'warning' | 'neutral'> = { SENT: 'success', DELIVERED: 'success', FAILED: 'danger', SKIPPED: 'warning', QUEUED: 'neutral' };
const statusLabel: Record<string, string> = { SENT: 'Sent', DELIVERED: 'Delivered', FAILED: 'Failed', SKIPPED: 'Not sent', QUEUED: 'Sending' };

/** A phone textbee hasn't heard from in 15 minutes is probably off, asleep or out of signal. */
const phoneStale = computed(() => {
  const seen = status.data.value?.sms.device?.lastSeenAt;
  return !!seen && Date.now() - new Date(seen).getTime() > 15 * 60_000;
});

const test = reactive({ channel: 'SMS' as 'SMS' | 'EMAIL', to: '', sending: false, error: '' });
async function sendTest() {
  test.error = '';
  test.sending = true;
  try {
    const res = await api.post<{ status: string; error: string | null }>('/admin/messaging/test', { channel: test.channel, to: test.to });
    if (res.status === 'SENT') toast.success(test.channel === 'SMS' ? 'Test SMS handed to the phone.' : 'Test email sent.');
    else test.error = res.error ?? 'It was not sent.';
    status.refresh();
    list.refresh();
  } catch (e: any) {
    test.error = e?.fields?.to ?? e?.message ?? 'Could not send.';
  } finally {
    test.sending = false;
  }
}

const channelOptions = [
  { label: 'Texts and emails', value: '' },
  { label: 'Texts (SMS)', value: 'SMS' },
  { label: 'Emails', value: 'EMAIL' },
];
const statusOptions = [
  { label: 'Any outcome', value: '' },
  { label: 'Failed', value: 'FAILED' },
  { label: 'Not sent (not set up)', value: 'SKIPPED' },
  { label: 'Sent', value: 'SENT' },
];
const columns = [
  { key: 'createdAt', label: 'When' },
  { key: 'what', label: 'Message' },
  { key: 'recipient', label: 'To' },
  { key: 'status', label: 'Outcome' },
  { key: 'org', label: 'Organisation', hideBelow: 'lg' as const },
];
</script>

<template>
  <div class="flex flex-col gap-5">
    <BmPageHeader title="Texts & emails" description="Reset codes, rider logins and reminders. The message text is never stored." />

    <div class="grid gap-3 md:grid-cols-2">
      <BmCard>
        <div class="flex items-start gap-3">
          <Smartphone class="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 font-bold">
              SMS
              <BmBadge :tone="status.data.value?.sms.enabled ? 'success' : 'warning'" size="sm">{{ status.data.value?.sms.enabled ? 'On' : 'Not set up' }}</BmBadge>
            </p>
            <template v-if="status.data.value?.sms.enabled">
              <p class="mt-1 text-small text-ink-muted">Through {{ status.data.value.sms.provider }}<template v-if="status.data.value.sms.device">, phone {{ status.data.value.sms.device.id.slice(-6) }}</template>.</p>
              <p v-if="status.data.value.sms.balance !== null" class="mt-2 text-small font-semibold" :class="status.data.value.sms.balance < 100 ? 'text-warning' : 'text-success'">
                Credit left: KES {{ status.data.value.sms.balance.toLocaleString('en-KE', { maximumFractionDigits: 2 }) }}<template v-if="status.data.value.sms.balance < 100"> (top up soon)</template>
              </p>
              <p v-if="status.data.value.sms.deviceError" class="mt-2 flex gap-1.5 text-small font-semibold text-danger">
                <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{{ status.data.value.sms.deviceError }}
              </p>
              <p v-else-if="status.data.value.sms.device" class="mt-2 flex gap-1.5 text-small font-semibold" :class="phoneStale || !status.data.value.sms.device.enabled ? 'text-warning' : 'text-success'">
                <component :is="phoneStale || !status.data.value.sms.device.enabled ? CircleAlert : CircleCheck" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <template v-if="!status.data.value.sms.device.enabled">The phone is switched off in textbee.</template>
                  <template v-else-if="phoneStale">Phone last seen {{ fmt.relative(status.data.value.sms.device.lastSeenAt) }}. Check it is on, charged and online.</template>
                  <template v-else>Phone online<template v-if="status.data.value.sms.device.lastSeenAt">, seen {{ fmt.relative(status.data.value.sms.device.lastSeenAt) }}</template>.</template>
                </span>
              </p>
            </template>
            <p v-else class="mt-1 text-small text-ink-muted">Add SMSLEOPARD_API_KEY and SMSLEOPARD_API_SECRET (or TEXTBEE_API_KEY) to the server's .env, then restart the API.</p>
          </div>
        </div>
      </BmCard>
      <BmCard>
        <div class="flex items-start gap-3">
          <Mail class="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="flex flex-wrap items-center gap-2 font-bold">
              Email
              <BmBadge :tone="status.data.value?.email.enabled ? 'success' : 'warning'" size="sm">{{ status.data.value?.email.enabled ? 'On' : 'Not set up' }}</BmBadge>
            </p>
            <p v-if="status.data.value?.email.enabled" class="mt-1 break-all text-small text-ink-muted">From {{ status.data.value.email.from }} through {{ status.data.value.email.provider }}.</p>
            <p v-else class="mt-1 text-small text-ink-muted">Add RESEND_API_KEY and MAIL_FROM to the server's .env, then restart the API.</p>
          </div>
        </div>
      </BmCard>
    </div>

    <div v-if="status.data.value" class="grid grid-cols-3 gap-3">
      <BmStatTile label="Sent, last 24h" :value="String(status.data.value.last24h.sent)" />
      <BmStatTile label="Failed, last 24h" :value="String(status.data.value.last24h.failed)" />
      <BmStatTile label="Not sent, last 24h" :value="String(status.data.value.last24h.skipped)" />
    </div>

    <BmCard v-if="t.canWrite.value">
      <form class="flex flex-col gap-3 sm:flex-row sm:items-end" novalidate @submit.prevent="sendTest">
        <BmSegmented
          v-model="test.channel"
          :options="[
            { label: 'SMS', value: 'SMS' },
            { label: 'Email', value: 'EMAIL' },
          ]"
          aria-label="Send a test by"
        />
        <BmInput
          v-model="test.to"
          class="min-w-0 flex-1"
          :label="test.channel === 'SMS' ? 'Send a test SMS to' : 'Send a test email to'"
          :type="test.channel === 'SMS' ? 'tel' : 'email'"
          :placeholder="test.channel === 'SMS' ? '0712 345 678' : 'you@example.com'"
          :icon="test.channel === 'SMS' ? MessageSquareText : Mail"
          :error="test.error"
        />
        <BmButton type="submit" :icon="Send" :loading="test.sending" :disabled="!test.to">Send test</BmButton>
      </form>
    </BmCard>

    <BmFilterBar>
      <BmSelect v-model="filters.channel" :options="channelOptions" size="sm" class="w-48" aria-label="Channel" />
      <BmSelect v-model="filters.status" :options="statusOptions" size="sm" class="w-52" aria-label="Outcome" />
    </BmFilterBar>

    <BmCard padding="none">
      <BmTable :columns="columns" :rows="list.rows.value" :loading="list.pending.value" dense :empty-icon="MessageSquareText" empty-title="Nothing sent yet">
        <template #cell-createdAt="{ row }"><span class="whitespace-nowrap bm-tabular">{{ fmt.dateTime(row.createdAt) }}</span></template>
        <template #cell-what="{ row }">
          <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
            <component :is="row.channel === 'SMS' ? Smartphone : Mail" class="size-4 text-ink-muted" aria-hidden="true" />
            {{ purposeLabel[row.purpose] ?? row.purpose }}
          </span>
        </template>
        <template #cell-recipient="{ row }"><span class="break-all">{{ row.recipient }}</span></template>
        <template #cell-status="{ row }">
          <BmBadge :tone="statusTone[row.status] ?? 'neutral'" size="sm">{{ statusLabel[row.status] ?? row.status }}</BmBadge>
          <p v-if="row.error" class="mt-1 max-w-xs text-caption text-ink-muted">{{ row.error }}</p>
        </template>
        <template #cell-org="{ row }"><span class="text-ink-muted">{{ row.organizationName ?? '—' }}</span></template>
      </BmTable>
      <div class="border-t border-line px-4 py-2">
        <BmPagination v-model:page="list.page.value" :page-size="list.pageSize" :total="list.total.value" />
      </div>
    </BmCard>
  </div>
</template>
