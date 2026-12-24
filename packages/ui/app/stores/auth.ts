import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { hasPermission, type AuthResponse, type MeResponse, type Permission, type SessionUser } from '@endeshapay/shared';
import { ApiError } from '../utils/api-error';
import { unsubscribePushOnLogout } from '../composables/usePush';

type RoleName = 'OWNER' | 'MANAGER' | 'RIDER' | 'SUPER_ADMIN' | 'SUPPORT';

const ORG_KEY = 'bm.currentOrgId';
const REMEMBER_KEY = 'bm.remember';
const SESSION_MARK = 'bm.session';
/** Rider app only: who was signed in, so the app still opens with no signal. */
const OFFLINE_ME_KEY = 'bm.offline.me';

/**
 * Session state. The access token lives only in memory; the refresh token is an
 * HttpOnly cookie set by the API (same origin via the /api proxy).
 */
export const useAuthStore = defineStore('auth', () => {
  const config = useRuntimeConfig();
  const user = ref<SessionUser | null>(null);
  const me = ref<MeResponse | null>(null);
  const accessToken = ref<string | null>(null);
  const currentOrgId = ref<string | null>(null);
  const ready = ref(false);
  /** The last session check could not reach the API (offline, or a deploy in progress). */
  const unreachable = ref(false);

  let initPromise: Promise<void> | null = null;
  let refreshPromise: Promise<boolean> | null = null;

  const appKind = computed(() => String(config.public.appKind || ''));
  const isAuthenticated = computed(() => !!accessToken.value && !!user.value);
  /** Opened with no signal: the saved rider is shown, but nothing can be sent yet. */
  const offlineSession = computed(() => !accessToken.value && !!user.value && unreachable.value);
  const mustChangePassword = computed(() => !!user.value?.mustChangePassword);

  const membership = computed(() => me.value?.memberships.find((m) => m.organization.id === currentOrgId.value) ?? me.value?.memberships[0] ?? null);

  const role = computed<RoleName | null>(() => {
    if (!me.value) return null;
    if (appKind.value === 'admin') return me.value.platformRole ?? null;
    if (appKind.value === 'rider') return me.value.rider ? 'RIDER' : null;
    return membership.value?.role ?? null;
  });

  const org = computed(() => {
    if (membership.value && appKind.value !== 'rider') return membership.value.organization;
    const r = me.value?.rider;
    return r ? { id: r.organizationId, name: r.organizationName, slug: '', status: 'ACTIVE' as const, timezone: r.timezone, currency: 'KES' } : null;
  });

  const timezone = computed(() => org.value?.timezone ?? 'Africa/Nairobi');
  const currency = computed(() => org.value?.currency ?? 'KES');

  function can(permission: Permission): boolean {
    return hasPermission(role.value, permission);
  }

  function apply(res: AuthResponse) {
    accessToken.value = res.accessToken;
    user.value = { ...res.user, mustChangePassword: res.mustChangePassword || res.user.mustChangePassword };
  }

  function clear() {
    accessToken.value = null;
    user.value = null;
    me.value = null;
    unreachable.value = false;
    if (import.meta.client) localStorage.removeItem(OFFLINE_ME_KEY);
  }

  /** Riders open the app where there is often no signal: remember who they are (not the token). */
  function saveOfflineMe(res: MeResponse) {
    if (!import.meta.client || appKind.value !== 'rider') return;
    try {
      localStorage.setItem(OFFLINE_ME_KEY, JSON.stringify(res));
    } catch {
      /* storage full or blocked: offline start just falls back to the login screen */
    }
  }

  /**
   * No signal at start-up: show the last signed-in rider their saved screens. There is no access
   * token, so nothing can be sent until the session is checked again (see the 'online' listener).
   */
  function restoreOfflineMe(): boolean {
    if (!import.meta.client || appKind.value !== 'rider') return false;
    try {
      const raw = localStorage.getItem(OFFLINE_ME_KEY);
      const saved = raw ? (JSON.parse(raw) as MeResponse) : null;
      if (!saved?.user?.id) return false;
      me.value = saved;
      user.value = saved.user;
      return true;
    } catch {
      return false;
    }
  }

  async function refresh(): Promise<boolean> {
    if (!refreshPromise) {
      refreshPromise = $fetch<AuthResponse>('/auth/refresh', {
        baseURL: config.public.apiBase as string,
        method: 'POST',
        credentials: 'include',
        body: {},
      })
        .then(async (res) => {
          const previousUserId = user.value?.id;
          unreachable.value = false;
          apply(res);
          if (res.me) {
            applyMe(res.me);
            return true;
          }
          // The refresh cookie now belongs to a different account (another tab signed in, the
          // cookie is shared across dev ports, or the database was re-seeded): reload memberships
          // so X-Organization-Id is never a stale id the API rejects with "not a member".
          if (previousUserId && previousUserId !== res.user.id) await fetchMe().catch(() => undefined);
          return true;
        })
        .catch((e) => {
          // Only a real "no" from the API ends the session. No signal, or the API restarting
          // during a deploy (502/503/504), says nothing about the session: keep the refresh
          // cookie and let the caller show "can't reach" instead of the login form.
          const status = ApiError.from(e).status;
          if (status === 0 || status >= 500) {
            unreachable.value = true;
          } else {
            clear();
          }
          return false;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  async function fetchMe() {
    const res = await $fetch<MeResponse>('/auth/me', {
      baseURL: config.public.apiBase as string,
      headers: accessToken.value ? { Authorization: `Bearer ${accessToken.value}` } : {},
      credentials: 'include',
    }).catch((e) => {
      throw ApiError.from(e);
    });
    applyMe(res);
    return res;
  }

  function applyMe(res: MeResponse) {
    me.value = res;
    user.value = res.user;
    saveOfflineMe(res);
    if (appKind.value !== 'rider' && appKind.value !== 'admin') {
      const stored = import.meta.client ? localStorage.getItem(ORG_KEY) : null;
      const ids = res.memberships.map((m) => m.organization.id);
      currentOrgId.value = stored && ids.includes(stored) ? stored : (ids[0] ?? null);
    }
  }

  /** Restore a session from the refresh cookie. Safe to call many times. */
  function init(): Promise<void> {
    if (!initPromise) {
      initPromise = (async () => {
        try {
          if (import.meta.client && localStorage.getItem(REMEMBER_KEY) === 'false' && !sessionStorage.getItem(SESSION_MARK)) {
            // "Keep me signed in" was off and this is a new browser session.
            await logout(true);
            return;
          }
          // Newer APIs return the profile with the refresh; older ones need /auth/me.
          if (await refresh()) {
            if (!me.value) await fetchMe();
          } else if (unreachable.value) {
            restoreOfflineMe();
          }
        } catch {
          clear();
        } finally {
          ready.value = true;
        }
      })();
    }
    return initPromise;
  }

  // Signal is back after an offline start: check the session again so actions work without a reload.
  if (import.meta.client) {
    window.addEventListener('online', () => {
      if (!unreachable.value) return;
      void refresh().then(async (ok) => {
        if (ok && !me.value) await fetchMe().catch(() => undefined);
      });
    });
  }

  async function login(identifier: string, password: string, remember = true) {
    try {
      const res = await $fetch<AuthResponse>('/auth/login', {
        baseURL: config.public.apiBase as string,
        method: 'POST',
        credentials: 'include',
        body: { identifier, password, app: appKind.value },
      });
      apply(res);
      if (import.meta.client) {
        localStorage.setItem(REMEMBER_KEY, String(remember));
        sessionStorage.setItem(SESSION_MARK, '1');
      }
      if (res.me) applyMe(res.me);
      else await fetchMe();
      ready.value = true;
      return res;
    } catch (e) {
      throw ApiError.from(e);
    }
  }

  async function logout(silent = false) {
    if (import.meta.client) await unsubscribePushOnLogout(config.public.apiBase as string, accessToken.value);
    try {
      await $fetch('/auth/logout', {
        baseURL: config.public.apiBase as string,
        method: 'POST',
        credentials: 'include',
        headers: accessToken.value ? { Authorization: `Bearer ${accessToken.value}` } : {},
      });
    } catch {
      /* already logged out */
    }
    clear();
    if (import.meta.client) sessionStorage.removeItem(SESSION_MARK);
    if (!silent) await navigateTo('/login');
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    try {
      await $fetch('/auth/change-password', {
        baseURL: config.public.apiBase as string,
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken.value}` },
        body: { currentPassword, newPassword },
      });
    } catch (e) {
      throw ApiError.from(e);
    }
    if (user.value) user.value = { ...user.value, mustChangePassword: false };
    await fetchMe().catch(() => undefined);
  }

  function setOrg(id: string) {
    currentOrgId.value = id;
    if (import.meta.client) localStorage.setItem(ORG_KEY, id);
  }

  return {
    user,
    me,
    accessToken,
    currentOrgId,
    ready,
    unreachable,
    appKind,
    isAuthenticated,
    offlineSession,
    mustChangePassword,
    membership,
    role,
    org,
    timezone,
    currency,
    can,
    init,
    refresh,
    fetchMe,
    login,
    logout,
    changePassword,
    setOrg,
    clear,
  };
});
