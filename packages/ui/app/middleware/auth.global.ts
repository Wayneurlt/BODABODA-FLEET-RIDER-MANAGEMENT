/**
 * Global guard for every app. Pages opt out with definePageMeta({ public: true }).
 * Front-end guards are UX only — the API enforces every permission.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore();
  await auth.init();

  const isPublic = to.meta.public === true;
  if (isPublic) {
    // Signed-in users skip login/register screens (but may open reset links).
    if (auth.isAuthenticated && to.meta.authPage === true && !auth.mustChangePassword) return navigateTo('/');
    return;
  }

  if (!auth.isAuthenticated) {
    return navigateTo({ path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} });
  }

  if (auth.mustChangePassword && to.path !== '/change-password') {
    return navigateTo('/change-password');
  }
});
