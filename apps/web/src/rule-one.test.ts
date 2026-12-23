// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The screens know no package, module, record type, view, workflow, role or metric by name (rule 1;
// decision 0017, section 7): what a project shows comes with the answer of the server. The engine and
// the server have the same test over every id (libs/engine/tests/rule-one.test.ts).

const PACKAGES = join(import.meta.dirname, '../../../packages')
const PARTS = ['modules', 'record_types', 'views', 'workflows', 'roles', 'metrics'] as const

/** Names of the platform that a role of a ready package happens to have too. */
const PLATFORM: ReadonlySet<string> = new Set(['third_party', 'project_manager'])

type Part = Readonly<Record<string, unknown>>

function packageIds(): ReadonlySet<string> {
  const names = readdirSync(PACKAGES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map(({ name }) => name)
  const inside = names.flatMap((name) =>
    readdirSync(join(PACKAGES, name))
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => {
        const part = JSON.parse(readFileSync(join(PACKAGES, name, file), 'utf8')) as Part
        return PARTS.flatMap((key) => Object.keys((part[key] as Part | undefined) ?? {}))
      }),
  )
  return new Set([...names, ...inside])
}

const ids = packageIds()
/** Whole words at the start of a text, a key or an access: "weld", `weld`, x.weld. */
const found = (source: string): readonly string[] =>
  [...source.matchAll(/(?:['"`]|(?<!\.)\.)([a-z][a-z0-9_]*)\b/g)]
    .map((match) => match[1] ?? '')
    .filter((word) => ids.has(word) && !PLATFORM.has(word))

describe('no id of a ready package is written in the source of the screens', () => {
  it('reads the packages, and finds what it looks for', () => {
    expect(ids.size).toBeGreaterThan(150)
    expect(found("if (id === 'weld_log') return module.ndt")).toEqual(['weld_log', 'ndt'])
  })

  it('finds none', () => {
    const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|test-support|^test\//.test(file))
    expect(files.length).toBeGreaterThan(100)
    const hits = files.flatMap((file) =>
      found(readFileSync(join(import.meta.dirname, file), 'utf8')).map((id) => `${id}: ${file}`),
    )
    expect(hits).toEqual([])
  })
})
