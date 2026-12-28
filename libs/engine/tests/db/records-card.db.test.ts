// The record of a card (decision 0032, part A; K3): read as every single record is, with the values past its links that
// the card shows, and with the fields that say nothing on it. A condition past a link is asked of what the person sees.
import { afterAll, beforeAll, expect, it } from 'vitest'
import { compileAccess, compileRecords, effectiveAccess, readCardRecord } from '../../src/index.ts'
import { change, person, role, US } from '../support.ts'
import { FILTER_DEFINITION, nameFor } from './definition.ts'
import { link, openTestDatabase, record } from './world.ts'
import type { TestDatabase } from './world.ts'

const field = (name: string, when: object): { at: string[]; set: object } => ({
  at: ['record_types', 'job', 'fields', name],
  set: { type: 'text', label: nameFor(`job.${name}`), visible_when: when },
})
const reads = { job: ['read'], doc: ['read'] }
const DEFINITION = change(
  FILTER_DEFINITION,
  field('asked', { field: 'doc.title', is: 'yes' }),
  field('noted', { field: 'note', is_not: null }),
  field('dated', { field: 'created_at', lte: 'today' }),
  {
    at: ['views', 'job_card'],
    set: {
      ...{ type: 'detail', module: 'jobs', label: nameFor('card'), record_type: 'job' },
      sections: [{ label: nameFor('section'), fields: ['origin.note', 'doc'] }],
    },
  },
  { at: ['roles', 'sees'], set: role({ records: reads }) },
  { at: ['roles', 'blind'], set: role({ records: reads, hidden_fields: { doc: ['title'] } }) },
  { at: ['roles', 'near'], set: role({ party_scope: 'own', records: reads }) },
)
const COMPILED = compileAccess(DEFINITION)
const MODELS = compileRecords(DEFINITION)

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

it('has the values past its links, and names the fields whose condition does not hold', async () => {
  const world = await db.project([{ id: US, kind: 'subcontractor' }])
  const doc = record('doc', { data: { title: 'yes' } })
  const from = record('job', { party: US, data: { note: 'from there' } })
  const job = record('job', { party: US, data: { note: 'here' } })
  await db.add(world, [doc, from, job], [link(job, 'doc', doc), link(job, 'origin', from)])
  const read = async (
    key: string,
    id: string,
  ): Promise<Awaited<ReturnType<typeof readCardRecord>>> => {
    const access = effectiveAccess(COMPILED, person([key], { partyId: US }))
    const grant = access.record('job', 'read')
    if (grant === null) throw new Error('every role here reads jobs')
    const reader = { access, models: MODELS, userId: world.userId, at: world }
    return db.inScope(world, (tx) => readCardRecord(tx, reader, grant, id))
  }
  const seen = await read('sees', job.id)
  expect(seen?.values).toMatchObject({
    ...{ note: 'here', asked: null },
    origin: { items: [{ id: from.id, values: { note: 'from there' } }] },
    doc: { items: [{ id: doc.id, values: { title: 'yes' } }] },
  })
  // of the fixture: one leans on what nobody works out yet, the others on a result that is not there
  const always = ['cost_note', 'k1.reason', 'k2.reason']
  expect(seen?.unmet.toSorted()).toEqual(always)
  // a field under a condition on what is hidden from the role is hidden too, and not named
  const blind = await read('blind', job.id)
  expect(blind?.unmet.toSorted()).toEqual(always)
  expect(JSON.stringify(blind)).not.toMatch(/yes|asked/)
  // the document is of nobody they know: the link says that there is one, and the condition does not hold
  expect((await read('near', job.id))?.unmet).toContain('asked')
  const other = await read('sees', from.id)
  expect(other?.unmet.toSorted()).toEqual(['asked', ...always])
  expect(await read('sees', doc.id)).toBeNull()
})
