// Platform console for BodaManager staff (docs/DESIGN_SYSTEM.md §7).
export default defineNuxtConfig({
  extends: ['@bodamanager/ui'],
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
      titleTemplate: '%s · BodaManager Console',
      meta: [
        { name: 'robots', content: 'noindex, nofollow' },
        { name: 'theme-color', content: '#12150f' },
      ],
    },
  },
});
