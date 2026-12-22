// Global setup: builds the API and the web app once per run, the way they are built for use.
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { API_DIR, DATABASE_DIR, E2E_DIR, LOG_DIR, WEB_BUILD_VARIABLE, WEB_DIR } from './paths.ts'

/** The command file of a development tool, found from the package that uses it. */
export const toolOf = (packageDir: string, tool: string, file: string): string =>
  join(
    dirname(createRequire(join(packageDir, 'package.json')).resolve(`${tool}/package.json`)),
    file,
  )

function run(cwd: string, args: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true })
    let output = ''
    const keep = (chunk: Buffer): void => {
      output += chunk.toString()
    }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Derleme başarısız / build failed (${cwd}):\n${output}`))
    })
  })
}

const BUILD_PREFIX = 'web-'
const HOUR_MS = 60 * 60 * 1000

/** Builds of runs that were ended by force; a run that is still going is younger than this. */
async function removeOldBuilds(dist: string): Promise<void> {
  for (const name of await readdir(dist)) {
    const folder = join(dist, name)
    const { mtimeMs } = await stat(folder)
    if (!name.startsWith(BUILD_PREFIX) || Date.now() - mtimeMs < HOUR_MS) continue
    await rm(folder, { recursive: true, force: true })
  }
}

export default async function build(): Promise<() => Promise<void>> {
  await rm(LOG_DIR, { recursive: true, force: true })
  await mkdir(LOG_DIR, { recursive: true })
  await mkdir(DATABASE_DIR, { recursive: true })
  // A folder of its own: the developer's apps/web/dist stays as it is.
  const dist = join(E2E_DIR, 'dist')
  await removeOldBuilds(dist)
  const web = await mkdtemp(join(dist, BUILD_PREFIX))
  const removeWeb = (): Promise<void> => rm(web, { recursive: true, force: true })
  try {
    await Promise.all([
      run(API_DIR, [toolOf(E2E_DIR, 'typescript', 'bin/tsc'), '-p', 'tsconfig.build.json']),
      run(WEB_DIR, [toolOf(WEB_DIR, 'vite', 'bin/vite.js'), 'build', '--outDir', web]),
    ])
  } catch (error) {
    await removeWeb()
    throw error
  }
  process.env[WEB_BUILD_VARIABLE] = web
  return removeWeb
}
