// Rider app: mobile-first SPA + installable PWA (docs/DESIGN_SYSTEM.md §7).
export default defineNuxtConfig({
  extends: ['@bodamanager/ui'],
  compatibilityDate: '2025-07-15',
  ssr: false,
  devServer: { port: 3002 },
  // Rider-only identity (navy + boda orange). Loaded after the shared layer's CSS.
  css: ['~/assets/css/rider.css'],
  runtimeConfig: {
    public: {
      appKind: 'rider',
      appName: 'BodaManager Rider',
    },
  },
  app: {
    head: {
      title: 'BodaManager Rider',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#24360d' },
        { name: 'description', content: 'Your daily target, payments and leave in one simple app.' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
        { rel: 'apple-touch-icon', href: '/icon.svg' },
      ],
    },
  },
});
