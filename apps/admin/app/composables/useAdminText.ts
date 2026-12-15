import { toCents } from '@bodamanager/shared';

export function useAdminText() {
  const auth = useAuthStore();
  /** Money string → number of shillings, for charts only (never for arithmetic). */
  const shillings = (v: string | null | undefined) => (v ? toCents(v) / 100 : 0);
  const canWrite = computed(() => auth.role === 'SUPER_ADMIN');
  const authEventLabel: Record<string, string> = {
    LOGIN_SUCCESS: 'Login',
    LOGIN_FAILED: 'Failed login',
    LOGOUT: 'Logout',
    LOGOUT_ALL: 'Logout (all devices)',
    REFRESH_REUSE_DETECTED: 'Token reuse detected',
    PASSWORD_CHANGED: 'Password changed',
    PASSWORD_RESET_REQUESTED: 'Reset requested',
    PASSWORD_RESET_COMPLETED: 'Password reset',
    ACCOUNT_ACTIVATED: 'Account activated',
  };
  const alertTypes = new Set(['LOGIN_FAILED', 'REFRESH_REUSE_DETECTED']);
  return { shillings, canWrite, authEventLabel, alertTypes };
}
