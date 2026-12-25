import type { BillingCheckoutResult, BillingOverview, BillingVerifyResult } from '@endeshapay/shared';

/**
 * The owner's billing (each bike paid for on its own, through Paystack): shared by the Billing
 * page, the bike pages and the reminder banner.
 */
export function useBilling() {
  const api = useApi();
  const billing = useState<BillingOverview | null>('bm.billing', () => null);

  async function load(): Promise<BillingOverview> {
    billing.value = await api.get<BillingOverview>('/org/billing');
    return billing.value;
  }

  /**
   * Opens Paystack's payment page for the chosen bikes, a month or a year each. The browser leaves
   * the app and comes back with ?reference=… (to the bike's page for one bike paid from there).
   */
  async function pay(input: { motorbikeIds: string[]; billingCycle?: 'MONTHLY' | 'ANNUAL'; returnTo?: 'billing' | 'bike' }): Promise<void> {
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

  /** Where one bike stands, from the last billing loaded. */
  const bikeState = (id: string) => billing.value?.bikes.find((b) => b.id === id) ?? null;

  return { billing, load, pay, verify, bikeState };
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
