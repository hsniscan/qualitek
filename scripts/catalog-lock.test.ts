// pnpm packages:lock and pnpm check:packages (decision 0012 §1), run as real commands on temporary
// git repositories with one small made-up package (rule 9). This repository is never touched.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lockText, updatedLock } from './catalog-lock.ts'

const SCRIPTS = dirname(fileURLToPath(import.meta.url))
const L = { tr: 'x', en: 'x' }

// Each test starts several git and node processes.
vi.setConfig({ testTimeout: 60_000 })

let base: string
let repo: string

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'qualitek-lock-'))
  repo = join(base, 'repo')
  mkdirSync(join(repo, 'packages', 'sample'), { recursive: true })
  git(repo, 'init', '--quiet', '--initial-branch=main')
  writePackage('1.0.0', 'x')
})

afterEach(() => {
  rmSync(base, { recursive: true, force: true })
})

function git(at: string, ...args: readonly string[]): string {
  const result = spawnSync(
    'git',
    ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args],
    { encoding: 'utf8' },
  )
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout.trim()
}

function writePackage(version: string, label: string): void {
  const dir = join(repo, 'packages', 'sample')
  const header = { id: 'sample', label: L, version, kind: 'discipline', requires: {} }
  const module = { label: { ...L, tr: label }, package: 'sample', order: 1, requires: [], menu: [] }
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ package: header, roles: {} }))
  writeFileSync(join(dir, 'ma.json'), JSON.stringify({ modules: { ma: module } }))
}

interface Run {
  readonly status: number | null
  readonly out: string
}

function run(script: 'packages-lock' | 'check-packages', at = repo): Run {
  const r = spawnSync(process.execPath, [join(SCRIPTS, `${script}.ts`), '--root', at], {
    encoding: 'utf8',
  })
  return { status: r.status, out: `${r.stdout}${r.stderr}` }
}

const lockFile = (): string => join(repo, 'packages', 'catalog.lock.json')
const readLockFile = (): Record<string, Record<string, string>> =>
  JSON.parse(readFileSync(lockFile(), 'utf8')) as Record<string, Record<string, string>>

/** Commits everything and makes that commit origin/main. */
function publish(): void {
  git(repo, 'add', '-A')
  git(repo, 'commit', '--quiet', '-m', 'main')
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
}

describe('check:packages', () => {
  it('skips the comparison on the first branch: origin/main is there, the lock file is not', () => {
    publish()
    expect(run('packages-lock').status).toBe(0)
    const check = run('check-packages')
    expect(check.status).toBe(0)
    expect(check.out).toContain('comparison skipped')
  })

  it('fails without origin/main and names the command that fetches it', () => {
    expect(run('packages-lock').status).toBe(0)
    const check = run('check-packages')
    expect(check.status).toBe(1)
    expect(check.out).toContain('git fetch origin main')
  })

  it('fails without a git repository at all', () => {
    expect(run('packages-lock').status).toBe(0)
    rmSync(join(repo, '.git'), { recursive: true, force: true })
    const check = run('check-packages')
    expect(check.status).toBe(1)
    expect(check.out).toContain('git fetch origin main')
  })

  it('fails when content locked on main changes under the same version', () => {
    run('packages-lock')
    publish()
    expect(run('check-packages')).toMatchObject({ status: 0 })
    writePackage('1.0.0', 'changed')
    const check = run('check-packages')
    expect(check.status).toBe(1)
    expect(check.out).toContain('sample@1.0.0')
  })

  it('fails when the lock row itself is rewritten or removed on the branch', () => {
    run('packages-lock')
    publish()
    // The branch hides a changed package by locking it again under the same version.
    writePackage('1.0.0', 'changed')
    rmSync(join(repo, '.git', 'refs', 'remotes'), { recursive: true, force: true })
    rmSync(lockFile())
    run('packages-lock')
    git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
    const rewritten = run('check-packages')
    expect(rewritten.status).toBe(1)
    expect(rewritten.out).toContain('raise the package')

    writePackage('1.1.0', 'changed')
    writeFileSync(lockFile(), '{}')
    const removed = run('check-packages')
    expect(removed.status).toBe(1)
    expect(removed.out).toContain('sample@1.0.0')
  })

  it('tells a branch that is behind main to take main, not to raise a version', () => {
    run('packages-lock')
    publish()
    const pushed = git(repo, 'rev-parse', 'HEAD')
    writePackage('1.0.1', 'next')
    run('packages-lock')
    publish()
    git(repo, 'checkout', '--quiet', '--detach', pushed)
    const behind = run('check-packages')
    expect(behind.status).toBe(1)
    expect(behind.out).toContain('sample@1.0.1')
    expect(behind.out).toContain('git merge origin/main')
    expect(behind.out).not.toContain('raise the package')
    // What the workflow does on a push: the pushed commit is main, whatever came after it.
    git(repo, 'update-ref', 'refs/remotes/origin/main', pushed)
    expect(run('check-packages')).toMatchObject({ status: 0 })
  })

  it('fails on a folder that cannot be a package and on a locked package without a folder', () => {
    run('packages-lock')
    publish()
    mkdirSync(join(repo, 'packages', 'my-pack'))
    const odd = run('check-packages')
    expect(odd.status).toBe(1)
    expect(odd.out).toContain('my-pack')
    // A message, not a crash.
    expect(odd.out).not.toContain('    at ')
    rmSync(join(repo, 'packages', 'my-pack'), { recursive: true })
    rmSync(join(repo, 'packages', 'sample'), { recursive: true })
    const gone = run('check-packages')
    expect(gone.status).toBe(1)
    expect(gone.out).toMatch(/sample: .*folder/)
  })

  it('works after the shallow fetch the workflow runs', () => {
    run('packages-lock')
    git(repo, 'add', '-A')
    git(repo, 'commit', '--quiet', '-m', 'main')
    git(repo, 'checkout', '--quiet', '-b', 'branch')
    writePackage('1.0.0', 'changed')
    git(repo, 'commit', '--quiet', '-am', 'branch')
    // What actions/checkout leaves behind: only the last commit of the branch, no origin/main.
    const clone = join(base, 'clone')
    mkdirSync(clone)
    git(clone, 'init', '--quiet')
    git(clone, 'remote', 'add', 'origin', repo)
    git(clone, 'fetch', '--quiet', '--no-tags', '--depth=1', 'origin', 'branch')
    git(clone, 'checkout', '--quiet', '--detach', 'FETCH_HEAD')
    expect(run('check-packages', clone).out).toContain('git fetch origin main')
    git(clone, 'fetch', '--quiet', '--no-tags', '--depth=1', 'origin', 'main')
    const check = run('check-packages', clone)
    expect(check.status).toBe(1)
    expect(check.out).toContain('sample@1.0.0')
    expect(check.out).not.toContain('git fetch origin main')
  })
})

describe('packages:lock', () => {
  it('refuses changed content of a version locked on main and leaves the file as it is', () => {
    run('packages-lock')
    publish()
    const before = readFileSync(lockFile(), 'utf8')
    writePackage('1.0.0', 'changed')
    const lock = run('packages-lock')
    expect(lock.status).toBe(1)
    expect(lock.out).toContain('raise the version')
    expect(readFileSync(lockFile(), 'utf8')).toBe(before)
  })

  it('rewrites a version only this branch has, as often as needed, and keeps the published row', () => {
    run('packages-lock')
    publish()
    const published = readLockFile()['sample']?.['1.0.0']
    writePackage('1.0.1', 'first')
    expect(run('packages-lock').status).toBe(0)
    const first = readLockFile()['sample']?.['1.0.1']
    writePackage('1.0.1', 'second')
    expect(run('packages-lock').status).toBe(0)
    const second = readLockFile()['sample']
    expect(second?.['1.0.1']).not.toBe(first)
    expect(second?.['1.0.0']).toBe(published)
    expect(run('check-packages').status).toBe(0)
  })

  it('forgets a package renamed before it was published, and keeps a published one', () => {
    run('packages-lock')
    publish()
    const draft = join(repo, 'packages', 'draft')
    cpSync(join(repo, 'packages', 'sample'), draft, { recursive: true })
    for (const file of ['package.json', 'ma.json']) {
      const text = readFileSync(join(draft, file), 'utf8')
      writeFileSync(join(draft, file), text.replaceAll('"sample"', '"draft"'))
    }
    expect(run('packages-lock').status).toBe(0)
    expect(Object.keys(readLockFile())).toEqual(['draft', 'sample'])
    rmSync(draft, { recursive: true })
    expect(run('check-packages').out).toContain('packages:lock')
    expect(run('packages-lock').status).toBe(0)
    expect(Object.keys(readLockFile())).toEqual(['sample'])
    expect(run('check-packages').status).toBe(0)
    // Published: the row stays, and the check says so.
    rmSync(join(repo, 'packages', 'sample'), { recursive: true })
    run('packages-lock')
    expect(Object.keys(readLockFile())).toEqual(['sample'])
    expect(run('check-packages').status).toBe(1)
  })

  it('rewrites no existing row when the main branch cannot be read, and says why', () => {
    expect(run('packages-lock').out).toContain('git fetch origin main')
    writePackage('1.0.0', 'changed')
    expect(run('packages-lock').status).toBe(1)
    writePackage('1.0.1', 'changed')
    expect(run('packages-lock').status).toBe(0)
    expect(Object.keys(readLockFile()['sample'] ?? {})).toEqual(['1.0.0', '1.0.1'])
  })
})

describe('updatedLock', () => {
  const [a, b] = ['a'.repeat(64), 'b'.repeat(64)] as const

  it('restores a published row this branch lost', () => {
    const update = updatedLock({}, { state: 'read', lock: { p: { '1.0.0': a } } }, [
      { id: 'p', version: '1.1.0', digest: b },
    ])
    expect(update).toEqual({
      ok: true,
      text: `${JSON.stringify({ p: { '1.0.0': a, '1.1.0': b } }, null, 2)}\n`,
    })
  })

  it('writes packages by id and versions by number', () => {
    const text = lockText([
      { id: 'q', version: '1.0.0', digest: a },
      { id: 'p', version: '1.10.0', digest: a },
      { id: 'p', version: '1.9.0', digest: b },
    ])
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['p', 'q'])
    expect(text.indexOf('1.9.0')).toBeLessThan(text.indexOf('1.10.0'))
  })
})
