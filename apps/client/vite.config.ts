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
        description: 'Fan game privé',
        theme_color: '#dc2626',
        background_color: '#0f172a',
        display: 'standalone',
        lang: 'fr',
        icons: [{ src: '/assets/items/poke-ball.png', sizes: '30x30', type: 'image/png' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
        maximumFileSizeToCacheInBytes: 5_000_000,
        runtimeCaching: [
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
