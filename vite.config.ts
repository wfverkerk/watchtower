import { defineConfig } from 'vitest/config'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

const virtualCopyUsageId = 'virtual:copy-usage'
const resolvedCopyUsageId = `\0${virtualCopyUsageId}`

function copyUsagePlugin(): Plugin {
  return {
    name: 'watchtower-copy-usage',
    resolveId(id) {
      return id === virtualCopyUsageId ? resolvedCopyUsageId : undefined
    },
    load(id) {
      if (id !== resolvedCopyUsageId) return

      const sourceRoot = join(process.cwd(), 'src')
      const usages: Record<string, string[]> = {}
      const visit = (directory: string) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const file = join(directory, entry.name)
          if (entry.isDirectory()) {
            if (entry.name !== 'dev') visit(file)
            continue
          }
          if (!/\.(?:ts|vue)$/.test(entry.name) || entry.name.includes('.test.') || file.endsWith('/i18n/messages.ts')) continue
          this.addWatchFile(file)
          const source = readFileSync(file, 'utf8')
          const relativePath = relative(process.cwd(), file).replaceAll('\\', '/')
          const literals = /(['"`])([a-z][\w]*(?:\.[a-zA-Z]\w*)+)\1/g
          for (const match of source.matchAll(literals)) {
            const key = match[2]
            const line = source.slice(0, match.index).split('\n').length
            usages[key] ??= []
            usages[key].push(`${relativePath}:${line}`)
          }
        }
      }
      visit(sourceRoot)
      for (const value of Object.values(usages)) {
        value.splice(0, value.length, ...new Set(value))
      }
      return `export default ${JSON.stringify(usages)}`
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH || '/',
  define: {
    __BUILD_ID__: JSON.stringify(process.env.VITE_BUILD_ID?.trim().slice(0, 12) || (command === 'serve' ? 'dev' : `local-${Date.now().toString(36)}`)),
  },
  plugins: [
    copyUsagePlugin(),
    tailwindcss(),
    vue(),
    VitePWA({
      injectRegister: null,
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png'],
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
    setupFiles: ['./test/setup.ts'],
  },
}))
