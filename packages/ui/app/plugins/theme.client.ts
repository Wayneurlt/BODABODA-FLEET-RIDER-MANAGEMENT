export default defineNuxtPlugin(() => {
  const theme = useTheme();
  theme.apply();
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => theme.apply());
  }
});

declare module '#app' {
  interface PageMeta {
    /** Reachable without a session. */
    public?: boolean;
    /** Login/register style page: signed-in users are redirected home. */
    authPage?: boolean;
  }
}

export {};
