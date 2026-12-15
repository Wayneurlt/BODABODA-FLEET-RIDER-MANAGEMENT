import tailwindcss from '@tailwindcss/vite';

/**
 * Public landing page (endeshapay.com). Unlike the three apps it is prerendered to real HTML
 * (fast first paint on phones, readable by search engines) and does not extend the UI layer,
 * so no auth store or API calls; it shares only the design tokens (assets/css/landing.css).
 * App URLs can be changed at build time: NUXT_PUBLIC_OWNER_URL, NUXT_PUBLIC_RIDER_URL.
 */
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: true,
  devServer: { port: 3004 },
  css: ['~/assets/css/landing.css'],
  vite: { plugins: [tailwindcss() as never] },
  nitro: { prerender: { routes: ['/'], crawlLinks: false } },
  runtimeConfig: {
    public: {
      siteUrl: 'https://endeshapay.com',
      ownerUrl: 'https://app.endeshapay.com',
      riderUrl: 'https://rider.endeshapay.com',
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#24360d' },
        { name: 'format-detection', content: 'telephone=no' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  typescript: { strict: true },
});
