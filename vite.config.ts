import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const isTauriBuild = Boolean(process.env.TAURI_ENV_PLATFORM);

  return {
    define: {
      // Never inline the Desktop OAuth client secret into Web/PWA or Capacitor bundles.
      'import.meta.env.VITE_GOOGLE_CLIENT_SECRET_DESKTOP': JSON.stringify(
        isTauriBuild ? (env.VITE_GOOGLE_CLIENT_SECRET_DESKTOP ?? '') : ''
      ),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icons/icon.svg'],
        manifest: {
          name: 'Protask',
          short_name: 'Protask',
          description:
            'A smart, lighthearted task manager that helps you plan your to-dos, block time on your calendar, and actually get things done.',
          theme_color: '#1e2530',
          background_color: '#f1f4f9',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          icons: [
            {
              src: '/icons/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    clearScreen: false,
    build: {
      target: 'es2022',
      sourcemap: false,
    },
  };
});
