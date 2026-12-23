// Whose name a person is told in a record they read (decision 0019 §7, "Kim başka firmadan"): the table of the decision
// line by line, on real rows. Whatever is not told as a name is told as somebody else, never as an id.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { ReadCell, ReadFields, ReadRecord } from '../../src/index.ts'
import { access, addChanges, addPeople, nameParty, readAll, setPeople } from './read-world.ts'
import type { Asking } from './read-world.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
let world: World
let us: string
let them: string
/** A colleague, somebody of the other company, one who came from there to us, one who left us, one for no company. */
let people: Readonly<
  Record<'me' | 'mate' | 'rival' | 'moved' | 'left' | 'office' | 'nobody', string>
>

beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

beforeEach(async () => {
  ;[us, them] = [randomUUID(), randomUUID()]
  world = await db.project([
    { id: us, kind: 'subcontractor' },
    { id: them, kind: 'subcontractor' },
  ])
  await nameParty(db.owner, them, 'them_co', 'Rakip Firma')
  people = {
    ...{ me: randomUUID(), mate: randomUUID(), rival: randomUUID(), moved: randomUUID() },
    ...{ left: randomUUID(), office: randomUUID(), nobody: randomUUID() },
  }
  await addPeople(db.owner, world, [
    { id: people.me, name: 'Ben Kendim', party: us },
    { id: people.mate, name: 'Bizden Biri', party: us },
    { id: people.rival, name: 'Rakip Kişi', party: them },
    { id: people.moved, name: 'Gelen Kişi', party: us },
    { id: people.left, name: 'Giden Kişi', party: us, active: false },
    { id: people.office, name: 'Merkez Kişisi', party: null },
    { id: people.nobody, name: 'Projede Olmayan' },
  ])
})

const asking = (...roles: string[]): Asking => ({
  access: access(roles, { partyId: us }),
  userId: people.me,
})
const read = (
  who: Asking,
  { type, id }: TestRecord,
  fields: ReadFields = 'all',
): Promise<ReadRecord | undefined> =>
  db.inScope(world, async (tx) => (await readAll(tx, world, who, [type, [id]], { fields }))[0])

const OTHER = { other: true }
const named = (id: string, name: string): object => ({ id, name })

interface Made {
  readonly uploader?: string
  readonly created?: string
  /** record.created_party_id. */
  readonly createdFor?: string | null
  readonly updated?: string
  readonly changes?: readonly (readonly [by: string, party: string | null])[]
}

/** A job of ours, opened and changed as it says. */
async function jobBy(made: Made): Promise<TestRecord> {
  const { uploader, created = people.me, createdFor = us, updated = people.me, changes = [] } = made
  const data = uploader === undefined ? {} : { uploader }
  const job = record('job', { party: us, created: createdFor, data })
  await db.add(world, [job])
  await setPeople(db.owner, [{ record: job.id, created, updated }])
  await addChanges(
    db.owner,
    world,
    changes.map(([by, party]) => ({ record: job, by, party })),
  )
  return job
}

/** What a narrow person and one who sees every record are told of a field. */
async function told(job: TestRecord, field: string): Promise<readonly unknown[]> {
  const [narrow, wide] = [await read(asking('near'), job), await read(asking('all'), job)]
  return [narrow?.values[field], wide?.values[field]]
}

describe('a field that names a person', () => {
  it('goes by the company of their last membership, ended or not', async () => {
    const cases: readonly (readonly [string, string, boolean])[] = [
      [people.me, 'Ben Kendim', true],
      [people.mate, 'Bizden Biri', true],
      [people.left, 'Giden Kişi', true],
      [people.moved, 'Gelen Kişi', true],
      [people.rival, 'Rakip Kişi', false],
      [people.office, 'Merkez Kişisi', false],
    ]
    for (const [uploader, name, isOurs] of cases) {
      const wide = named(uploader, name)
      expect(await told(await jobBy({ uploader }), 'uploader'), name).toEqual([
        isOurs ? wide : OTHER,
        wide,
      ])
    }
  })

  it('of somebody who never was in the project says nothing to those who are told of all', async () => {
    const job = await jobBy({ uploader: people.nobody })
    expect(await told(job, 'uploader')).toEqual([OTHER, null])
  })
})

describe('who opened a record', () => {
  it('goes by the company it was opened for, whatever the person is today', async () => {
    const { moved, rival, mate, me } = people
    const cases: readonly (readonly [string, string, string | null, boolean])[] = [
      ['came from them later', moved, them, false],
      ['came to us before', moved, us, true],
      ['went to them later', rival, us, true],
      ['a colleague, for no company', mate, null, false],
      ['themselves, for another company', me, them, true],
    ]
    for (const [what, created, createdFor, isNamed] of cases) {
      const [narrow, wide] = await told(await jobBy({ created, createdFor }), 'created_by')
      expect(wide, what).toMatchObject({ id: created })
      expect(narrow, what).toEqual(isNamed ? wide : OTHER)
    }
  })
})

describe('who changed it last', () => {
  it('goes by the company of their own last change, not of anybody else’s', async () => {
    const { moved, mate, rival } = people
    const cases: readonly (readonly [string, Made['changes'], boolean])[] = [
      ...([
        [
          'last for them',
          [
            [moved, us],
            [moved, them],
          ],
          false,
        ],
        [
          'last for us',
          [
            [moved, them],
            [moved, us],
          ],
          true,
        ],
        [
          'somebody of ours came after',
          [
            [moved, them],
            [mate, us],
          ],
          false,
        ],
        [
          'somebody of theirs came after',
          [
            [moved, us],
            [rival, them],
          ],
          true,
        ],
        ['for no company', [[moved, null]], false],
        ['no change of theirs is written', [[mate, us]], false],
      ] as const),
    ]
    for (const [what, changes = [], isNamed] of cases) {
      const [narrow, wide] = await told(await jobBy({ updated: moved, changes }), 'updated_by')
      expect(wide, what).toEqual(named(moved, 'Gelen Kişi'))
      expect(narrow, what).toEqual(isNamed ? wide : OTHER)
    }
  })

  it('is asked of this record and not of what they did elsewhere', async () => {
    const [ours, theirs] = [
      await jobBy({ updated: people.moved, changes: [[people.moved, them]] }),
      await jobBy({ updated: people.moved, changes: [[people.moved, us]] }),
    ]
    const both = await db.inScope(world, (tx) =>
      readAll(tx, world, asking('near'), ['job', [ours.id, theirs.id]], { fields: ['updated_by'] }),
    )
    expect(both.map(({ values }) => values['updated_by'])).toEqual([
      OTHER,
      named(people.moved, 'Gelen Kişi'),
    ])
  })
})

describe('a linked record', () => {
  it('goes by how the person sees the records of its own type', async () => {
    // every thing, but only their own jobs
    const both = asking('near', 'all_things')
    const job = await jobBy({ uploader: people.rival, created: people.rival, createdFor: them })
    const thing = record('thing', { party: them, created: them, data: { by: people.rival } })
    await db.add(world, [thing], [link(thing, 'origin', job)])
    const r = await read(both, thing, ['by', 'origin.uploader', 'origin.created_by'])
    expect(r?.values['by']).toEqual(named(people.rival, 'Rakip Kişi'))
    expect((r?.values['origin'] as ReadCell).items[0]?.values).toEqual({
      ...{ uploader: OTHER, created_by: OTHER },
    })
  })
})

it('no id of anybody of another company is anywhere, nor their name', async () => {
  const { rival } = people
  const job = await jobBy({
    ...{ uploader: rival, created: rival, createdFor: them, updated: rival },
    changes: [[rival, them]],
  })
  const text = JSON.stringify(await read(asking('near'), job))
  for (const word of [rival, 'Rakip Kişi', '@example.test']) expect(text).not.toContain(word)
  expect(JSON.stringify(await read(asking('all'), job))).toContain('Rakip Kişi')
})

describe('parties', () => {
  it('have their names in the values and in the key; one nobody knows is not given', async () => {
    const thing = record('thing', {
      ...{ key: '@them_co|K\\|1|\\@x', party: us, data: { maker: them } },
    })
    const lost = record('thing', { key: 'L', party: us, data: { maker: randomUUID() } })
    await db.add(world, [thing, lost])
    const r = await read(asking('near'), thing)
    expect(r?.key).toBe('Rakip Firma / K|1 / @x')
    expect(r?.values['maker']).toEqual({ id: them, name: 'Rakip Firma' })
    expect((await read(asking('near'), lost))?.values['maker']).toBeNull()
  })
})
