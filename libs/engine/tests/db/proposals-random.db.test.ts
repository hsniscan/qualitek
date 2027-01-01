// Who is told of a value that waits, and who may say yes to it (decision 0034 §7), in random worlds against a real
// database. What is expected is worked out by hand from the sentences of the decision, without the code of the engine;
// and the rule as it is asked of a record that was read (mayDecide) says the same as the statement.
import { sql } from '@qualitek/db/query'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { countProposals } from '../../src/index.ts'
import type { ProposalCounts, ToldProposal } from '../../src/index.ts'
import { recordParties } from '../../src/access/assignments.ts'
import { mayDecide } from '../../src/access/decide.ts'
import { rowFilter } from '../../src/access/row-filter.ts'
import { asking, handsOf, PROPOSAL_DEFINITION } from './proposals-world.ts'
import type { ProposalRow, SheetRow } from './proposals-world.ts'
import { random } from './random-world.ts'
import { openWriteDatabase } from './write-world.ts'
import type { WriteDatabase, Work, Writer } from './write-world.ts'

const WORLDS = Number(process.env['PROPOSAL_WORLDS'] ?? 6)
const SIDES = ['decide', 'own'] as const

/** The roles of proposals-world.ts, said once more: what each sees, and where it is asked for a yes. */
interface ByHand {
  readonly scope: 'all' | 'own' | 'assigned'
  readonly asked: readonly string[]
  readonly blind?: string
}
const ROLES: Readonly<Record<string, ByHand>> = {
  main: { scope: 'all', asked: ['seal', 'tests.paper'] },
  checker: { scope: 'all', asked: ['seal', 'mark'], blind: 'tests.paper' },
  site: { scope: 'all', asked: [] },
  narrow: { scope: 'own', asked: ['tests.paper', 'mark'] },
  sub: { scope: 'own', asked: [] },
  given: { scope: 'assigned', asked: [] },
  onlooker: { scope: 'all', asked: [] },
}
const PLACES = { seal: 'seal', mark: 'mark', 'left.paper': 'tests.paper', note: 'note' } as const

interface Sheet extends SheetRow {
  readonly planFirm: string | null
  readonly given: readonly string[]
  readonly deleted: boolean
}
interface Person extends Writer {
  readonly roles: readonly string[]
  readonly partyId: string | null
}

const isOwnWork = (sheet: Sheet, scope: ByHand['scope'], party: string | null): boolean => {
  if (scope === 'all') return true
  if (party === null) return false
  if (scope === 'own') return [sheet.holder, sheet.helper].includes(party)
  return [sheet.holder, sheet.creator, ...sheet.given].includes(party)
}

function expected(
  person: Person,
  sheet: Sheet,
  proposal: ProposalRow,
): readonly [boolean, boolean] {
  const field = PLACES[proposal.path as keyof typeof PLACES]
  if (sheet.deleted || field === 'note') return [false, false]
  const roles = person.roles.flatMap((id) => ROLES[id] ?? [])
  const sees = roles.some(
    ({ scope, blind }) =>
      blind !== field &&
      (isOwnWork(sheet, scope, person.partyId) ||
        (person.partyId !== null && sheet.planFirm === person.partyId)),
  )
  const decides = roles.some(
    ({ scope, asked }) => asked.includes(field) && isOwnWork(sheet, scope, person.partyId),
  )
  const isOwn =
    proposal.askedBy === person.userId ||
    (person.partyId !== null && proposal.partyId === person.partyId)
  return [sees && decides, sees && isOwn]
}

let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase(PROPOSAL_DEFINITION)
})
afterAll(() => db.close())

const counting: Work<ProposalCounts> = (tx, writer) => {
  const grant = writer.access.record('sheet', 'read')
  if (grant === null) throw new Error('reads no sheets')
  return countProposals(tx, writer, grant)
}

/** The sheets whose field the person may decide, as the rule answers that is asked of a record in memory. */
const inMemory =
  (path: string): Work<readonly string[]> =>
  async (tx, { access, at }) => {
    const [read, asked] = [access.record('sheet', 'read'), access.deciding('sheet', path)]
    if (read === null || asked === null) return []
    const [rows, parties] = [rowFilter(read, at), recordParties(asked, at)]
    const found = await sql<{ id: string; marks: unknown; parties: unknown }>`
      select r.id, ${rows.marks('r')} as marks, ${parties.parties('r')} as parties from record r
       where ${rows.exists('r')}`.execute(tx)
    return found.rows.flatMap(({ id, ...row }) => {
      const target = {
        marks: rows.marksOf(row.marks, id),
        parties: parties.partiesOf(row.parties, id),
      }
      return mayDecide(access, { type: 'sheet', path }, target) ? [id] : []
    })
  }

const idsOf = (told: readonly ToldProposal[] | undefined): readonly string[] =>
  (told ?? []).map(({ id }) => id).sort()

it.each(Array.from({ length: WORLDS }, (_, n) => n + 1))('world %i', async (seed) => {
  const next = random(seed * 7919)
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
  const at = await db.project()
  const firms = [at.us, at.them, null] as const
  const people: Person[] = []
  for (let n = 0; n < 9; n += 1) {
    const roles = [...new Set([pick(Object.keys(ROLES)), pick(Object.keys(ROLES))])]
    // a role for one company counts only with one
    const isNarrow = roles.some((id) => ROLES[id]?.scope !== 'all')
    const partyId = isNarrow ? pick([at.us, at.them]) : pick(firms)
    people.push({ ...(await db.person(at, roles, partyId)), roles, partyId })
  }
  const hands = handsOf(db, at, people[0]?.userId ?? '')
  const plans = new Map<string | null, string>()
  for (const firm of firms) plans.set(firm, await hands.record('plan', { holder: firm }))
  const sheets: Sheet[] = []
  const proposals: ProposalRow[] = []
  for (let n = 0; n < 14; n += 1) {
    const own = { holder: pick(firms), helper: pick(firms), creator: pick(firms) }
    const id = await hands.record('sheet', { ...own, no: `S-${String(n)}` })
    const planFirm = pick(firms)
    await hands.link(id, 'plan', plans.get(planFirm) ?? '')
    const given = [at.us, at.them].filter(() => next() < 0.3)
    for (const firm of given) await hands.give(id, firm)
    const deleted = next() < 0.1
    sheets.push({ ...own, ...{ id, no: '', data: {}, planFirm, given, deleted } })
    for (const path of Object.keys(PLACES)) {
      if (next() < 0.3) continue
      const { userId: askedBy, partyId } = pick(people)
      const status = pick(['open', 'open', 'rejected', 'accepted', 'withdrawn'] as const)
      const proposal = { recordId: id, path, askedBy, partyId, status, value: '2026-02-03' }
      const made = await hands.propose(proposal)
      proposals.push({
        ...proposal,
        ...{ id: made, before: null, ownerThen: null, runId: null },
        ...{ decidedBy: null, decidedFor: null, note: null },
      })
    }
    if (deleted)
      await db.owner.query('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
        ...[id, askedByOf(people)],
      ])
  }
  const sheetOf = new Map(sheets.map((sheet) => [sheet.id, sheet]))
  let decided = 0
  for (const person of people) {
    const where = `${person.roles.join('+')} of ${String(person.partyId)}`
    const rights = proposals.map((proposal) => {
      const sheet = sheetOf.get(proposal.recordId)
      if (sheet === undefined) throw new Error('no such sheet')
      return { proposal, rights: expected(person, sheet, proposal) }
    })
    const those = (keep: (d: boolean, o: boolean) => boolean): readonly ProposalRow[] =>
      rights.filter(({ rights: [d, o] }) => keep(d, o)).map(({ proposal }) => proposal)
    const all = await db.write(at, person, asking())
    expect(idsOf(all?.proposals), where).toEqual(idsOf(those((d, o) => d || o) as never))
    for (const told of all?.proposals ?? []) {
      const one = rights.find(({ proposal }) => proposal.id === told.id)
      const isOpen = one?.proposal.status === 'open'
      expect(told.canDecide, where).toBe(isOpen && one.rights[0])
      expect(told.canWithdraw, where).toBe(isOpen && one.proposal.askedBy === person.userId)
    }
    for (const [n, side] of SIDES.entries()) {
      const page = await db.write(at, person, asking({ side }))
      expect(idsOf(page?.proposals), `${where}: ${side}`).toEqual(
        idsOf(those((...both) => both[n] === true) as never),
      )
    }
    const open = those((d) => d).filter(({ status }) => status === 'open')
    const own = those((_d, o) => o)
    const mine = (status: string): number => own.filter((one) => one.status === status).length
    expect(await db.write(at, person, counting), where).toEqual({
      toDecide: { values: open.length, records: new Set(open.map((one) => one.recordId)).size },
      own: {
        ...{ open: mine('open'), accepted: mine('accepted') },
        ...{ rejected: mine('rejected'), withdrawn: mine('withdrawn') },
      },
    })
    decided += open.length
    for (const field of ['seal', 'mark', 'tests.paper']) {
      const may = await db.write(at, person, inMemory(field))
      const byHand = sheets.filter(
        (sheet) =>
          expected(person, sheet, {
            path: Object.entries(PLACES).find(([, path]) => path === field)?.[0],
          } as never)[0],
      )
      expect([...may].sort(), `${where}: ${field}`).toEqual(byHand.map(({ id }) => id).sort())
    }
  }
  expect(decided).toBeGreaterThan(0)
})

const askedByOf = (people: readonly Person[]): string => people[0]?.userId ?? ''
