export default defineNuxtConfig({
  extends: ['@endeshapay/ui'],
  compatibilityDate: '2025-07-15',
  ssr: false,
  devServer: { port: 3000 },
  runtimeConfig: {
    public: {
      appKind: 'owner',
    },
  },
  app: {
    head: {
      title: 'EndeshaPay',
      titleTemplate: '%s · EndeshaPay',
      meta: [{ name: 'description', content: 'Manage your bodaboda fleet, riders and daily remittances in one place.' }],
    },
  },
});
