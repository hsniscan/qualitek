// The sample of the packages folder (decision 0026 §5): what the server refuses to start with, what the three notations
// become, and that the reader knows nothing of what is in the file.
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { preparePackages } from '../packages/setup.ts'
import { packageFolder, samplePackage, type PackageFolder } from '../test-support/package-folder.ts'
import { readSample, sampleRecords, type Sample } from './sample.ts'

let folder: PackageFolder
beforeEach(() => {
  folder = packageFolder()
  folder.write('beta', samplePackage('beta'))
  folder.lock()
})
afterEach(() => {
  folder.remove()
})

const RECORDS = [
  { type: 'beta_t', name: 'one', values: { f1: '1', on: { $day: 0 }, by: { $party: 'Örnek A' } } },
  {
    ...{ type: 'beta_t', name: 'two' },
    values: { f1: '2', to: { set: [{ slot: 0, id: { $record: 'one' } }] }, on: [{ $day: -12 }] },
  },
]
const FILE = {
  ...{ version: 3, name: { tr: 'Deneme', en: 'Trial' }, packages: ['beta'] },
  parties: [{ name: 'Örnek A', kind: 'subcontractor' }],
  records: RECORDS,
}
const write = (content: unknown, name = 'trial_log.json'): void => {
  folder.write('_samples', { [name]: content })
}
const read = (): Sample => {
  const sample = readSample(loadCatalog(folder.dir), folder.dir)
  if (sample === null) throw new Error('no sample')
  return sample
}
/** The second record with other values. */
const withValues = (values: object): object => ({
  ...FILE,
  records: [RECORDS[0], { type: 'beta_t', name: 'two', values }],
})

describe('the file', () => {
  it('is read with its mark: its own name and its version', () => {
    write(FILE)
    expect(read()).toMatchObject({ mark: 'trial_log.3', name: FILE.name, packages: ['beta'] })
    expect(preparePackages(folder.dir)).toMatchObject({ ok: true, sample: { mark: 'trial_log.3' } })
  })

  it('does not have to be there: a folder of other packages offers no sample', () => {
    expect(preparePackages(folder.dir)).toMatchObject({ ok: true, sample: null })
  })

  it('of the repository is read, and the catalog has the packages it had', () => {
    const catalog = loadCatalog()
    expect(catalog.order).toEqual(['core', 'welding', 'piping'])
    expect(readSample(catalog)?.records.length).toBeGreaterThan(3000)
  })

  it.each<[string, unknown, string]>([
    ['no JSON', '{', 'JSON'],
    ['no version', { ...FILE, version: undefined }, 'version'],
    ['a part nobody knows', { ...FILE, extra: 1 }, 'extra'],
    ['a name in one language', { ...FILE, name: { tr: 'Deneme' } }, 'en'],
    ['a name no project may have', { ...FILE, name: { tr: ' ', en: 'Trial' } }, 'tr'],
    ['a party of no kind', { ...FILE, parties: [{ name: 'Örnek A', kind: 'x' }] }, 'kind'],
    ['a party twice', { ...FILE, parties: [...FILE.parties, ...FILE.parties] }, 'Örnek A'],
    ['no record', { ...FILE, records: [] }, 'records'],
    ['a record without a type', { ...FILE, records: [{ name: 'one', values: {} }] }, 'type'],
    ['a record twice', { ...FILE, records: [RECORDS[0], RECORDS[0]] }, 'one'],
    ['a package the catalog does not have', { ...FILE, packages: ['gone'] }, 'gone'],
    ['a record further down', { ...FILE, records: [RECORDS[1], RECORDS[0]] }, '"one"'],
    ['a record that points to itself', withValues({ to: { $record: 'two' } }), '"two"'],
    ['a party that is not there', withValues({ by: { $party: 'Örnek B' } }), 'Örnek B'],
    ['a day to come', withValues({ on: { $day: 1 } }), '$day 1'],
    ['a part of a day', withValues({ on: { $day: -0.5 } }), '$day -0.5'],
    ['another notation', withValues({ on: { $now: 1 } }), '$now'],
    ['a notation with something beside it', withValues({ on: { $day: 0, x: 1 } }), '$day'],
  ])('with %s keeps the server from starting', (_name, content, said) => {
    write(content)
    const result = preparePackages(folder.dir)
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining(said) as string })
    expect(!result.ok && result.message).toContain('_samples')
  })

  it('is the only one there, and has a name of its own', () => {
    folder.write('_samples', {})
    expect(preparePackages(folder.dir)).toMatchObject({ ok: false })
    write(FILE, 'Trial-Log.json')
    expect(preparePackages(folder.dir)).toMatchObject({ ok: false })
    folder.remove()
    folder = packageFolder()
    folder.write('beta', samplePackage('beta'))
    folder.lock()
    write(FILE)
    write(FILE, 'another.json')
    expect(preparePackages(folder.dir)).toMatchObject({ ok: false })
  })
})

const PROJECT = {
  ...{ id: 'p1', openedAt: new Date('2026-12-30T21:30:00Z'), timeZone: 'Europe/Istanbul' },
  parties: new Map([['Örnek A', 'party-a']]),
}

describe('the records', () => {
  it('have the ids and the days in the place of the notations, wherever they stand', () => {
    write(FILE)
    const [one, two] = sampleRecords(read(), PROJECT)
    // half past midnight at the site, still the day before in UTC
    expect(one).toMatchObject({
      type: 'beta_t',
      values: { f1: '1', on: '2026-12-31', by: 'party-a' },
    })
    expect(two?.values).toEqual({
      ...{ f1: '2', to: { set: [{ slot: 0, id: one?.id }] }, on: ['2026-12-19'] },
    })
  })

  it('count the days where the project is, over a new year and a change of the clocks', () => {
    write(withValues({ on: { $day: -300 } }))
    const on = (openedAt: string, timeZone: string): unknown =>
      sampleRecords(read(), { ...PROJECT, openedAt: new Date(openedAt), timeZone })[1]?.values['on']
    expect(on('2028-01-01T04:00:00Z', 'America/New_York')).toBe('2027-03-06')
    expect(on('2028-01-01T04:00:00Z', 'Asia/Tokyo')).toBe('2027-03-07')
  })

  it('have the same ids every time in one project and others in another', () => {
    write(FILE)
    const ids = (id: string): readonly string[] =>
      sampleRecords(read(), { ...PROJECT, id }).map((record) => record.id)
    expect(ids('p1')).toEqual(ids('p1'))
    expect(new Set([...ids('p1'), ...ids('p2')]).size).toBe(4)
    for (const id of ids('p1'))
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u)
  })

  it('are not made with a party left out', () => {
    write(FILE)
    expect(() => sampleRecords(read(), { ...PROJECT, parties: new Map() })).toThrow('Örnek A')
  })
})

it('reads the file without knowing one type, field, package or sample by name (rule 1)', () => {
  const sample = readSample(loadCatalog())
  if (sample === null) throw new Error('no sample')
  // the words of the notations and of the file itself
  const own = new Set(['name', 'id', 'set', 'slot'])
  const named = new Set([...sample.packages, sample.mark.split('.')[0] ?? ''])
  const collect = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    for (const [name, one] of Object.entries(value)) {
      if (!Array.isArray(value) && !own.has(name)) named.add(name)
      collect(one)
    }
  }
  for (const { type, values } of sample.records) {
    named.add(type)
    collect(values)
  }
  expect(named.size).toBeGreaterThan(20)
  const code = readFileSync(new URL('./sample.ts', import.meta.url), 'utf8')
  const words = new Set(code.match(/\$?\w+/gu))
  const notations = ['$record', '$party', '$day']
  expect([...named].filter((name) => words.has(name) && !notations.includes(name))).toEqual([])
})
