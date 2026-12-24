// Rider app: mobile-first SPA + installable PWA (docs/DESIGN_SYSTEM.md §7).
export default defineNuxtConfig({
  extends: ['@endeshapay/ui'],
  compatibilityDate: '2025-07-15',
  ssr: false,
  devServer: { port: 3002 },
  // Rider-only identity (navy + boda orange). Loaded after the shared layer's CSS.
  css: ['~/assets/css/rider.css'],
  runtimeConfig: {
    public: {
      appKind: 'rider',
      appName: 'EndeshaPay Rider',
    },
  },
  app: {
    head: {
      title: 'EndeshaPay Rider',
      // rider-app turns on the navy + orange theme; set here so the error page and the splash get it too.
      htmlAttrs: { lang: 'en', class: 'rider-app' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#141a2e' },
        { name: 'description', content: 'Your daily target, payments and leave in one simple app.' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
        { name: 'apple-mobile-web-app-title', content: 'EndeshaPay' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
      ],
    },
  },
});
