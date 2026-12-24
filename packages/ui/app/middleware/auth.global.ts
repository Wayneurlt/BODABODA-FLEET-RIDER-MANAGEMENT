import layouts from '#build/layouts.mjs';

/**
 * Global guard for every app. Pages opt out with definePageMeta({ public: true }).
 * Front-end guards are UX only — the API enforces every permission.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore();
  // Cold start on a slow connection: the router only fetches a page's code after every guard has
  // passed, and the layout's code only when it first renders; this guard waits a full round trip
  // for the session check. Start both downloads now so they overlap with it instead of queueing
  // after it (measured: two to three round trips, about 2 s each on slow 3G).
  if (import.meta.client && !auth.ready) {
    void preloadRouteComponents(to).catch(() => undefined);
    const layout = (layouts as Record<string, { __asyncLoader?: () => Promise<unknown> } | undefined>)[typeof to.meta.layout === 'string' ? to.meta.layout : 'default'];
    void layout?.__asyncLoader?.().catch(() => undefined);
  }
  await auth.init();

  const isPublic = to.meta.public === true;
  if (isPublic) {
    // Signed-in users skip login/register screens (but may open reset links).
    if (auth.isAuthenticated && to.meta.authPage === true && !auth.mustChangePassword) return navigateTo('/');
    return;
  }

  // Opened with no signal: let a rider see their saved screens instead of a login form they
  // cannot use anyway. The session is checked again as soon as the connection returns.
  if (!auth.isAuthenticated && !auth.offlineSession) {
    return navigateTo({ path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} });
  }

  if (auth.mustChangePassword && to.path !== '/change-password') {
    return navigateTo('/change-password');
  }
});
