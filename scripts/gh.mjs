import { spawnSync } from 'node:child_process'
import { chmod, mkdir, rename, rm, stat } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { get } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const version = '2.108.0'
const root = new URL('../', import.meta.url)
const toolDirectory = new URL('.tools/', root)
const executableName = process.platform === 'win32' ? 'gh.exe' : 'gh'
const executable = new URL(executableName, toolDirectory)

function releaseAsset() {
  const platform =
    process.platform === 'darwin'
      ? 'macOS'
      : process.platform === 'linux'
        ? 'linux'
        : process.platform === 'win32'
          ? 'windows'
          : null
  const architecture = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'amd64' : null
  if (!platform || !architecture) {
    throw new Error(`Unsupported platform for project-local GitHub CLI: ${process.platform}/${process.arch}`)
  }
  return `gh_${version}_${platform}_${architecture}.${platform === 'linux' ? 'tar.gz' : 'zip'}`
}

async function download(url, destination, redirects = 0) {
  if (redirects > 5) throw new Error('Too many redirects while downloading GitHub CLI.')
  await new Promise((resolve, reject) => {
    get(url, (response) => {
      if (response.statusCode && [301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume()
        const location = response.headers.location
        if (!location) return reject(new Error('GitHub CLI download returned a redirect without a location.'))
        download(new URL(location, url).toString(), destination, redirects + 1).then(resolve, reject)
        return
      }
      if (response.statusCode !== 200) {
        response.resume()
        reject(new Error(`GitHub CLI download failed with status ${response.statusCode}.`))
        return
      }
      pipeline(response, createWriteStream(destination)).then(resolve, reject)
    }).on('error', reject)
  })
}

async function install() {
  await mkdir(toolDirectory, { recursive: true })
  const asset = releaseAsset()
  const archive = join(tmpdir(), `watchtower-${asset}`)
  const extraction = join(tmpdir(), `watchtower-gh-${version}-${process.pid}`)
  const url = `https://github.com/cli/cli/releases/download/v${version}/${asset}`
  try {
    await download(url, archive)
    await rm(extraction, { recursive: true, force: true })
    await mkdir(extraction, { recursive: true })
    const command = asset.endsWith('.zip') ? (process.platform === 'win32' ? 'powershell.exe' : 'unzip') : 'tar'
    const args = asset.endsWith('.zip')
      ? process.platform === 'win32'
        ? ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${archive}' -DestinationPath '${extraction}' -Force`]
        : ['-q', archive, '-d', extraction]
      : ['-xzf', archive, '-C', extraction]
    const result = spawnSync(command, args, { stdio: 'inherit' })
    if (result.status !== 0) throw new Error(`Could not extract GitHub CLI (${command} exited with ${result.status}).`)
    const extracted = join(extraction, asset.replace(/\.(zip|tar\.gz)$/, ''), 'bin', executableName)
    await rename(extracted, executable)
    if (process.platform !== 'win32') await chmod(executable, 0o755)
  } finally {
    await rm(archive, { force: true })
    await rm(extraction, { recursive: true, force: true })
  }
}

try {
  await stat(executable)
} catch {
  await install()
}

const result = spawnSync(fileURLToPath(executable), process.argv.slice(2), { stdio: 'inherit' })
if (result.error) throw result.error
process.exit(result.status ?? 1)
