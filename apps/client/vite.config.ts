import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // The game registers the service worker itself (src/lib/pwa.ts): it checks for a new version now and then and
      // offers (then applies) the update, instead of leaving players on an old version until a hard refresh
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'PokéRanch',
        short_name: 'PokéRanch',
        description: 'Fan game Pokémon gratuit et non officiel : collection, arènes, Raids',
        theme_color: '#dc2626',
        background_color: '#0f172a',
        display: 'standalone',
        lang: 'fr',
        icons: [{ src: '/assets/items/poke-ball.png', sizes: '30x30', type: 'image/png' }],
      },
      workbox: {
        // The page itself (index.html) is NOT kept by the service worker: a reload always asks the server for it, so a
        // new release is there at once (its JS / CSS files have new names). Only the hashed bundle is precached.
        globPatterns: ['**/*.{js,css,woff,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 5_000_000,
        runtimeCaching: [
          {
            // Pages: the network first (the latest version), the last copy only when offline
            urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 4 },
          },
          {
            urlPattern: /\/assets\/.*\.(webp|png|ogg|json)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'pokemon-assets', expiration: { maxEntries: 6000 } },
          },
        ],
      },
    }),
  ],
  build: {
    // The Pokémon pictures are mounted over /assets in production: the JS / CSS bundle must live elsewhere
    assetsDir: 'bundle',
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3100',
      '/socket.io': { target: 'http://localhost:3100', ws: true },
    },
  },
});
