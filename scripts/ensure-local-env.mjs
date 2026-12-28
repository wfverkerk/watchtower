import { execFileSync } from 'node:child_process'
import { access, lstat, symlink } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const worktreeRoot = process.cwd()
const localEnv = resolve(worktreeRoot, '.env.local')

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

if (!(await exists(localEnv))) {
  try {
    const commonGitDirectory = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: worktreeRoot,
      encoding: 'utf8',
    }).trim()
    const mainWorktree = dirname(commonGitDirectory)
    const sourceEnv = resolve(mainWorktree, '.env.local')

    if (sourceEnv !== localEnv && (await exists(sourceEnv))) {
      await symlink(sourceEnv, localEnv)
      console.log(`Linked ${localEnv} to ${sourceEnv}`)
    } else {
      console.warn(
        'No local .env.local found. Copy .env.example and configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      )
    }
  } catch (reason) {
    console.warn(`Could not prepare local Supabase configuration: ${reason instanceof Error ? reason.message : reason}`)
  }
} else {
  const stats = await lstat(localEnv).catch(() => null)
  if (stats?.isSymbolicLink()) console.log(`Using linked ${localEnv}`)
}
