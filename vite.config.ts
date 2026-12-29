import { defineConfig } from 'vitest/config'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { copyUsagePlugin } from './build/plugins/copyUsagePlugin.ts'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH || '/',
  define: {
    __BUILD_ID__: JSON.stringify(
      process.env.VITE_BUILD_ID?.trim().slice(0, 12) ||
        (command === 'serve' ? 'dev' : `local-${Date.now().toString(36)}`),
    ),
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /node_modules\/@supabase\// },
            { name: 'vue-runtime', test: /node_modules\/(?:vue|@vue)\// },
            { name: 'vendor', test: /node_modules\// },
          ],
        },
      },
    },
  },
  plugins: [
    copyUsagePlugin(),
    tailwindcss(),
    vue(),
    VitePWA({
      injectRegister: null,
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon-16x16.png', 'favicon-32x32.png'],
      manifest: {
        id: './',
        name: 'Watchtower',
        short_name: 'Watchtower',
        description: 'Log basketbalwedstrijden en statistieken met Watchtower.',
        lang: 'nl',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#18101a',
        background_color: '#18101a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'build/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
}))
