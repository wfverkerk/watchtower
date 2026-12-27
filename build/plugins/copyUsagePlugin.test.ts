import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectCopyUsage, copyUsagePlugin, virtualCopyUsageId } from './copyUsagePlugin'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

function createProject() {
  const projectRoot = mkdtempSync(join(tmpdir(), 'watchtower-copy-usage-'))
  const sourceRoot = join(projectRoot, 'src')
  temporaryDirectories.push(projectRoot)
  mkdirSync(join(sourceRoot, 'features'), { recursive: true })
  mkdirSync(join(sourceRoot, 'dev'), { recursive: true })
  mkdirSync(join(sourceRoot, 'i18n'), { recursive: true })
  writeFileSync(join(sourceRoot, 'App.vue'), `<p>{{ t('app.title') }}</p>\n<span>${'${t(`team.name`)}'}</span>\n`)
  writeFileSync(join(sourceRoot, 'features', 'Match.ts'), `export const key = 'match.live'\nvoid key\n`)
  writeFileSync(join(sourceRoot, 'features', 'Repeated.vue'), `<p>{{ t('app.title') }} {{ t('app.title') }}</p>\n`)
  writeFileSync(join(sourceRoot, 'features', 'Ignored.test.ts'), `const key = 'test.only'\nvoid key\n`)
  writeFileSync(join(sourceRoot, 'features', 'Ignored.js'), `const key = 'javascript.only'\nvoid key\n`)
  writeFileSync(join(sourceRoot, 'dev', 'Catalog.vue'), `<p>{{ t('dev.only') }}</p>\n`)
  writeFileSync(join(sourceRoot, 'i18n', 'messages.ts'), `export default { key: 'messages.only' }\n`)
  return { projectRoot, sourceRoot }
}

describe('copy usage plugin', () => {
  it('collects TypeScript and Vue translation-like literals with stable locations', () => {
    const { projectRoot, sourceRoot } = createProject()

    expect(collectCopyUsage({ projectRoot, sourceRoot })).toEqual({
      'app.title': ['src/App.vue:1', 'src/features/Repeated.vue:1'],
      'team.name': ['src/App.vue:2'],
      'match.live': ['src/features/Match.ts:1'],
    })
  })

  it('registers scanned files as watched and exposes only the virtual module', async () => {
    const { projectRoot, sourceRoot } = createProject()
    const plugin = copyUsagePlugin({ projectRoot, sourceRoot })
    const addWatchFile = vi.fn()
    if (typeof plugin.resolveId !== 'function' || typeof plugin.load !== 'function') {
      throw new Error('Expected copy usage plugin resolveId and load hooks')
    }
    const resolveId = await plugin.resolveId.call({} as never, virtualCopyUsageId, undefined, {} as never)
    const resolvedId = resolveId as string

    expect(await plugin.resolveId.call({} as never, 'another-module', undefined, {} as never)).toBeUndefined()
    const output = (await plugin.load.call({ addWatchFile } as never, resolvedId, {} as never)) as string

    expect(output).toContain('"app.title"')
    expect(addWatchFile).toHaveBeenCalledTimes(3)
    expect(addWatchFile).toHaveBeenCalledWith(join(sourceRoot, 'App.vue'))
  })
})
