import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

export const virtualCopyUsageId = 'virtual:copy-usage'
const resolvedCopyUsageId = `\0${virtualCopyUsageId}`

type CopyUsagePluginOptions = {
  sourceRoot?: string
  projectRoot?: string
}

type CollectCopyUsageOptions = Required<CopyUsagePluginOptions> & {
  watchFile?: (file: string) => void
}

export function collectCopyUsage({
  sourceRoot,
  projectRoot,
  watchFile,
}: CollectCopyUsageOptions): Record<string, string[]> {
  const usages: Record<string, string[]> = {}

  function visit(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name)
      if (entry.isDirectory()) {
        if (entry.name !== 'dev') visit(file)
        continue
      }
      if (!/\.(?:ts|vue)$/.test(entry.name) || entry.name.includes('.test.') || file.endsWith('/i18n/messages.ts')) {
        continue
      }

      watchFile?.(file)
      const source = readFileSync(file, 'utf8')
      const relativePath = relative(projectRoot, file).replaceAll('\\', '/')
      const literals = /(['"`])([a-z][\w]*(?:\.[a-zA-Z]\w*)+)\1/g
      for (const match of source.matchAll(literals)) {
        const key = match[2]
        const line = source.slice(0, match.index).split('\n').length
        usages[key] ??= []
        if (!usages[key].includes(`${relativePath}:${line}`)) usages[key].push(`${relativePath}:${line}`)
      }
    }
  }

  visit(sourceRoot)
  return usages
}

export function copyUsagePlugin({
  sourceRoot = join(process.cwd(), 'src'),
  projectRoot = process.cwd(),
}: CopyUsagePluginOptions = {}): Plugin {
  return {
    name: 'watchtower-copy-usage',
    resolveId(id) {
      return id === virtualCopyUsageId ? resolvedCopyUsageId : undefined
    },
    load(id) {
      if (id !== resolvedCopyUsageId) return

      const usages = collectCopyUsage({
        sourceRoot,
        projectRoot,
        watchFile: (file) => this.addWatchFile(file),
      })
      return `export default ${JSON.stringify(usages)}`
    },
  }
}
