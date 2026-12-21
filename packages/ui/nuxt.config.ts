import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';

/**
 * EndeshaPay design-system layer. Apps extend it with `extends: ['@endeshapay/ui']`
 * and set `runtimeConfig.public.appKind` ('owner' | 'rider' | 'admin').
 */
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  // Shown while the SPA bundle loads; same background as <BmSplash /> so the hand-off is seamless.
  spaLoadingTemplate: fileURLToPath(new URL('./app/spa-loading-template.html', import.meta.url)),
  modules: ['@pinia/nuxt'],
  css: [fileURLToPath(new URL('./app/assets/css/main.css', import.meta.url))],
  components: [{ path: fileURLToPath(new URL('./app/components', import.meta.url)), pathPrefix: false }],
  imports: {
    dirs: [fileURLToPath(new URL('./app/stores', import.meta.url))],
  },
  vite: {
    plugins: [tailwindcss() as never],
    optimizeDeps: {
      include: ['lucide-vue-next', 'zod', '@endeshapay/shared', '@endeshapay/validation'],
    },
  },
  routeRules: {
    '/api/**': { proxy: process.env.NUXT_API_PROXY ?? 'http://localhost:4000/api/**' },
  },
  runtimeConfig: {
    public: {
      appKind: '',
      apiBase: '/api/v1',
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#24360d' },
        { name: 'format-detection', content: 'telephone=no' },
        // Installable on phones (PWA). Each app ships its own /manifest.webmanifest.
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'manifest', href: '/manifest.webmanifest' },
        // iOS needs a PNG; it is also what the home-screen icon is made from.
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },
  typescript: {
    strict: true,
  },
});
