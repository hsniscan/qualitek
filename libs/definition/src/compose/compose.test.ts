// Compose from in-memory packages (src/testing/compose-cases.ts): merge rules, extensions and every problem
// tools/compose.py reports. The expected lines come from tools/compose.py; the parity check re-runs both tools.
import { describe, expect, it } from 'vitest'
import { renderProblem } from '../errors.ts'
import { writeJson } from '../json/write.ts'
import { isObject } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { COMPOSE_CASES, skeletonFor } from '../testing/compose-cases.ts'
import type { ComposeCase } from '../testing/compose-cases.ts'
import { checkSkeleton, composeProject } from './compose.ts'
import { ComposeError } from './package-load.ts'
import type { PackageSource } from './package-load.ts'

function sources(c: ComposeCase): PackageSource[] {
  return c.requested.map((pid): PackageSource => {
    const files = c.packages[pid]
    if (files === undefined) return { id: pid, folder: `<pk>/${pid}`, missing: true }
    return {
      id: pid,
      folder: `<pk>/${pid}`,
      files: Object.entries(files).map(([name, content]) => ({
        name,
        path: `<pk>/${pid}/${name}`,
        content: { text: typeof content === 'string' ? content : JSON.stringify(content) },
      })),
    }
  })
}

function compose(c: ComposeCase): { definition?: JsonObject; problems: string[] } {
  const sk = (c.skeleton ?? skeletonFor(c.requested)) as JsonValue
  const skProblems = checkSkeleton(sk, '<sk>')
  if (skProblems.length > 0 || !isObject(sk)) return { problems: skProblems.map(renderProblem) }
  try {
    return { definition: composeProject(sk, sources(c)), problems: [] }
  } catch (e) {
    if (!(e instanceof ComposeError)) throw e
    return { problems: e.problems.map(renderProblem) }
  }
}

describe('compose cases (tools/compose.py output)', () => {
  it.each(COMPOSE_CASES.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const got = compose(c).problems.map((l) => l.replaceAll('\\', '/'))
    expect(got).toEqual(c.problems)
  })
})

describe('composed definition', () => {
  const ok = COMPOSE_CASES.find((c) => c.id === 'ok_extensions')
  const d = ok ? compose(ok).definition : undefined

  it('orders sections and installs packages in dependency order', () => {
    expect(d && Object.keys(d)).toEqual([
      'schema_version',
      'project',
      'modules',
      'option_lists',
      'record_types',
      'workflows',
      'rules',
      'metrics',
      'views',
      'imports',
      'templates',
      'scene',
      'roles',
      'schedules',
      'data_sources',
    ])
    expect(d && Object.keys(d['modules'] as object)).toEqual(['ma', 'mb'])
    expect((d?.['project'] as JsonObject)['packages']).toMatchObject({
      a: { version: '1.0.0', requires: {} },
      b: { requires: { a: '1' } },
    })
    expect(d?.['scene']).toEqual({ origin: { e: 0 }, sources: [], layers: [] })
  })

  it('adds extension fields with their module and records them in view extensions', () => {
    const rt = (d?.['record_types'] as Record<string, JsonObject>)['ta']
    const fields = rt?.['fields'] as Record<string, JsonObject>
    expect(Object.keys(fields['g1'] ?? {})).toEqual(['type', 'label', 'module', 'unit', 'default'])
    expect(fields['g2']).toEqual({ label: { tr: 'x', en: 'x' }, module: 'mb', type: 'text' })
    const views = d?.['views'] as Record<string, JsonObject>
    expect(views['ta_grid']?.['extensions']).toEqual([
      { module: 'mb', fields: ['g1', 'g2'], filters: ['g1'] },
    ])
    expect(views['ta_form']?.['extensions']).toEqual([{ module: 'mb', fields: ['g1'] }])
  })

  it('only adds role grants', () => {
    const role = (d?.['roles'] as Record<string, JsonObject>)['r1']
    expect(role).toMatchObject({
      modules: ['ma', 'mb'],
      records: { ta: ['read'] },
      hidden_fields: { ta: ['g1'] },
    })
  })

  it('writes the same text for the same input', () => {
    expect(d && writeJson(d)).toBe(d && writeJson(structuredClone(d)))
  })
})

describe('checkSkeleton', () => {
  it('rejects a non-object and an empty package list', () => {
    expect(checkSkeleton([], 's.json').map(renderProblem)).toEqual([
      's.json: top level must be an object',
    ])
    expect(
      checkSkeleton({ project: { name: 'n', languages: ['tr'] }, packages: [] }, 's').map(
        renderProblem,
      ),
    ).toEqual(["s: 'packages' must be a non-empty list of package ids"])
    expect(checkSkeleton(skeletonFor(['a']) as JsonValue, 's')).toEqual([])
  })
})
