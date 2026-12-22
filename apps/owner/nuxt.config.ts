export default defineNuxtConfig({
  extends: ['@endeshapay/ui'],
  compatibilityDate: '2025-07-15',
  ssr: false,
  devServer: { port: 3000 },
  runtimeConfig: {
    public: {
      appKind: 'owner',
      // Where the rider app lives: the "get the app" link and QR code point here. NUXT_PUBLIC_RIDER_APP_URL overrides it.
      riderAppUrl: 'https://rider.endeshapay.com',
    },
  },
  app: {
    head: {
      title: 'EndeshaPay',
      meta: [
        { name: 'description', content: 'Manage your bodaboda fleet, riders and daily remittances in one place.' },
        { name: 'apple-mobile-web-app-title', content: 'EndeshaPay' },
      ],
    },
  },
});
