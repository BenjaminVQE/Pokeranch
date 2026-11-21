import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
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
