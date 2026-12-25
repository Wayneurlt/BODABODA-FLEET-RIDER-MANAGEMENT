import type { BillingCheckoutResult, BillingOverview, BillingVerifyResult } from '@endeshapay/shared';

/**
 * The owner's billing (per-bike pricing, paid through Paystack): shared by the Billing page,
 * the add-a-bike page and the reminder banner.
 */
export function useBilling() {
  const api = useApi();
  const billing = useState<BillingOverview | null>('bm.billing', () => null);

  async function load(): Promise<BillingOverview> {
    billing.value = await api.get<BillingOverview>('/org/billing');
    return billing.value;
  }

  /** Opens Paystack's payment page. The browser leaves the app and comes back with ?reference=… */
  async function pay(input: { kind: 'RENEW' | 'ADD_BIKES'; bikes: number; billingCycle?: 'MONTHLY' | 'ANNUAL'; returnTo?: 'billing' | 'add-bike' }): Promise<void> {
    const res = await api.post<BillingCheckoutResult>('/org/billing/checkout', input);
    window.location.assign(res.authorizationUrl);
  }

  /**
   * After Paystack sends the owner back: asks the server how the payment went. M-Pesa can take a
   * few seconds to settle, so a pending payment is asked about again a few times.
   */
  async function verify(reference: string): Promise<BillingVerifyResult> {
    let res = await api.post<BillingVerifyResult>('/org/billing/verify', { reference });
    for (let i = 0; i < 5 && res.status === 'PENDING'; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      res = await api.post<BillingVerifyResult>('/org/billing/verify', { reference });
    }
    billing.value = res.billing;
    return res;
  }

  return { billing, load, pay, verify };
}

/** Reads Paystack's return (?reference=… or ?trxref=…) once and removes it from the address bar. */
export function takePaystackReference(): string | null {
  const route = useRoute();
  const router = useRouter();
  const raw = route.query.reference ?? route.query.trxref;
  const ref = typeof raw === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(raw) ? raw : null;
  if (raw !== undefined) {
    const { reference: _r, trxref: _t, ...rest } = route.query;
    void router.replace({ query: rest });
  }
  return ref;
}
