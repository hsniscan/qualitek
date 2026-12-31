// What of a definition goes into a company template (decision 0033 §2, F2): app_template_document takes
// out what belongs to one project and leaves everything else as it was. Every key the schema allows in
// the parts that hold such things is sorted by hand below, and so is every setting of the packages: a new
// one fails here until somebody says whether it stays. Every value is made up (rule 9).
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

const ROOT = join(import.meta.dirname, '..', '..')

let db: ScratchDatabase
let owner: pg.Client
beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})
afterAll(() => teardown([owner], db))

const template = async (document: unknown): Promise<unknown> =>
  (
    await owner.query<{ d: unknown }>('select app_template_document($1::jsonb) as d', [
      JSON.stringify(document),
    ])
  ).rows[0]?.d

interface Sorted {
  readonly stays: readonly string[]
  /** Emptied or taken out by app_template_document. */
  readonly goes: readonly string[]
}

const SORTED: Readonly<Record<string, Sorted>> = {
  project: {
    stays: ['languages', 'settings', 'packages', 'groupings', 'lists'],
    goes: ['name', 'parties'],
  },
  // All of them go with project.parties.
  party: { stays: [], goes: ['id', 'label', 'kind'] },
  recipient_list: { stays: ['label', 'module', 'roles'], goes: ['emails'] },
  data_source: {
    stays: ['id', 'module', 'label', 'type', 'history_days', 'forecast_days', 'fields'].concat(
      'record_type',
    ),
    goes: ['location'],
  },
  scene: { stays: ['sources', 'layers'], goes: ['origin', 'ground'] },
  view_common: { stays: ['type', 'label', 'description', 'module', 'extensions'], goes: [] },
  view_grid: {
    stays: [
      ...['record_type', 'columns', 'frozen', 'layout', 'filters', 'where', 'saved_filters'],
      ...['sort', 'edit', 'new_row', 'export', 'imports', 'actions'],
    ],
    goes: [],
  },
  view_form: { stays: ['record_type', 'sections', 'mobile', 'reads_as'], goes: [] },
  view_detail: { stays: ['record_type', 'header', 'sections', 'cards'], goes: [] },
  view_queue: { stays: ['workflow', 'step', 'columns', 'editable'], goes: [] },
  view_dashboard: { stays: ['filters', 'parts', 'export'], goes: [] },
  view_matrix: {
    stays: ['source', 'workflow', 'record_type', 'rows', 'columns', 'cell'],
    goes: [],
  },
  view_scene: { stays: ['layers', 'default_layer'], goes: [] },
  view_plan: { stays: ['record_type'], goes: ['image'] },
}

/** Settings of the packages: how a project works, not which one it is. All of them stay. */
const SETTINGS = [
  ...['ai_monthly_cap_credits', 'ncr_closure_due_days', 'approval_due_days'],
  // May be about one client. No page writes it yet; the one that does decides again (decision 0033 §2).
  'client_hold_piping_classes',
  ...['punch_closure_due_days', 'reject_rate_length_threshold_inch', 'qualification_warning_days'],
  ...['rt_reject_rate_target_percent', 'penalty_welds_per_reject', 'welder_first_rt_count'],
  ...['welder_first_rt_percent', 'continuity_days', 'check_mode_welder_active'],
  ...['check_mode_qualification_valid', 'check_mode_scope_process', 'check_mode_scope_size'],
  ...['check_mode_wps_approved', 'check_mode_welder_wps', 'check_mode_expiry_soon'],
  'check_mode_other_company',
]

interface Part {
  readonly properties?: Readonly<Record<string, { readonly enum?: readonly string[] }>>
}
const schema = JSON.parse(readFileSync(join(ROOT, 'schema', 'definition.schema.json'), 'utf8')) as {
  readonly $defs: Readonly<Record<string, Part>>
}

/** The keys of every `settings` object, wherever in the file it is. */
function settingsIn(value: unknown): readonly string[] {
  if (typeof value !== 'object' || value === null) return []
  const parts: readonly (readonly [string, unknown])[] = Object.entries(value)
  return parts.flatMap(([key, part]) =>
    key === 'settings' && typeof part === 'object' && part !== null
      ? Object.keys(part)
      : settingsIn(part),
  )
}

describe('every key is sorted', () => {
  it.each(Object.entries(SORTED))('%s', (name, { stays, goes }) => {
    const known = Object.keys(schema.$defs[name]?.properties ?? {})
    expect([...stays, ...goes].toSorted()).toEqual(known.toSorted())
  })

  it('every kind of view', () => {
    const kinds = schema.$defs['view']?.properties?.['type']?.enum ?? []
    const sorted = Object.keys(SORTED).filter((name) => /^view_(?!common)/.test(name))
    expect(kinds).not.toHaveLength(0)
    expect(kinds.map((kind) => `view_${kind}`).toSorted()).toEqual(sorted.toSorted())
  })

  it('every setting of the packages', () => {
    const files = ['core', 'piping', 'welding'].flatMap((folder) =>
      readdirSync(join(ROOT, 'packages', folder)).map((file) => join(folder, file)),
    )
    const found = files.flatMap((file) =>
      settingsIn(JSON.parse(readFileSync(join(ROOT, 'packages', file), 'utf8'))),
    )
    expect([...new Set(found)].toSorted()).toEqual(SETTINGS.toSorted())
  })
})

describe('app_template_document', () => {
  const label = { tr: 'Örnek', en: 'Sample' }
  const kept = {
    schema_version: 1,
    record_types: { sample: { fields: { image: { label }, location: { label } } } },
    archive: { fields: [{ record_type: 'sample', id: 'old' }] },
    roles: { boss: { label, emails: true } },
    schedules: [{ id: 'daily', at: '07:00' }],
    templates: { report: { file: 'report.docx' } },
  }
  const project = {
    languages: ['tr', 'en'],
    settings: { approval_due_days: { value: 3 } },
    packages: { base: { version: '1.0.0', label } },
    groupings: { shop: { name: 'stays' } },
  }
  const source = { id: 'weather', type: 'weather', fields: ['wind'] }

  it('takes out every path of the table and nothing else', async () => {
    const full = {
      ...kept,
      project: {
        ...project,
        name: 'Gizli Proje',
        parties: [{ id: 'client', label, kind: 'client' }],
        lists: {
          daily: { label, module: 'base', roles: ['boss'], emails: ['kisi@example.com'] },
          weekly: { label, module: 'base' },
        },
      },
      data_sources: [
        { ...source, location: { lat: 1, lon: 2 } },
        { ...source, id: 'second' },
      ],
      scene: {
        sources: [1],
        layers: [2],
        origin: { e: 1, n: 2, el: 3 },
        ground: { image: 'a.png' },
      },
      views: {
        plan: { type: 'plan', image: 'plan.png', record_type: 'sample' },
        list: { type: 'grid', columns: ['image'] },
      },
    }
    expect(await template(full)).toEqual({
      ...kept,
      project: {
        ...project,
        name: '-',
        parties: [],
        lists: {
          daily: { label, module: 'base', roles: ['boss'] },
          weekly: { label, module: 'base' },
        },
      },
      data_sources: [source, { ...source, id: 'second' }],
      scene: { sources: [1], layers: [2] },
      views: {
        plan: { type: 'plan', record_type: 'sample' },
        list: { type: 'grid', columns: ['image'] },
      },
    })
  })

  it('adds no part that was not there, and keeps the empty ones', async () => {
    expect(await template({ ...kept, project: { ...project, name: 'x', parties: [] } })).toEqual({
      ...kept,
      project: { ...project, name: '-', parties: [] },
    })
    const empty = { project: { lists: {} }, data_sources: [], scene: {}, views: {} }
    expect(await template(empty)).toEqual({
      ...empty,
      project: { lists: {}, name: '-', parties: [] },
    })
  })

  it('leaves what has another shape to the validator', async () => {
    const odd = {
      project: { name: '-', parties: [], lists: { a: 1 } },
      ...{ data_sources: ['a'], views: { b: null }, scene: 3 },
    }
    expect(await template(odd)).toEqual(odd)
  })
})
