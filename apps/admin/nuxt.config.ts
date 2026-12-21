// Platform console for EndeshaPay staff (docs/DESIGN_SYSTEM.md §7).
export default defineNuxtConfig({
  extends: ['@endeshapay/ui'],
  compatibilityDate: '2025-07-15',
  ssr: false,
  devServer: { port: 3003 },
  runtimeConfig: {
    public: {
      appKind: 'admin',
    },
  },
  app: {
    head: {
      title: 'Console',
      titleTemplate: '%s · EndeshaPay Console',
      meta: [
        { name: 'robots', content: 'noindex, nofollow' },
        { name: 'theme-color', content: '#12150f' },
        { name: 'apple-mobile-web-app-title', content: 'Console' },
      ],
    },
  },
});
