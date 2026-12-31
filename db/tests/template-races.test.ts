// Saving a template and starting a project with one at the same moment as something else (0042, 0043,
// decision 0033, F6, F9, F15), on two real connections: the second one waits for the account row the first one holds, and
// then asks again. That no two paths lock each other out is in scope-deadlocks.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newProject, projectDelete } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { install, installLock, installRoles, writeInstallRows } from './helpers/install.ts'
import { openLane } from './helpers/lock-paths.ts'
import type { Lane } from './helpers/lock-paths.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { memberDeactivate, memberId, memberSet } from './helpers/people-members.ts'
import { ROLES, installedFirm, memberOf, newParty } from './helpers/people.ts'
import { call, inScope, raceOn } from './helpers/races.ts'
import type { Act } from './helpers/races.ts'
import { currentDefinition } from './helpers/role-change.ts'
import {
  LIVE_TEMPLATES,
  namedDocument,
  newTemplate,
  templateRemove,
  templateRow,
  templateSave,
  templateSetDefinition,
} from './helpers/templates.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let lanes: readonly [Lane, Lane]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  lanes = [await openLane(db), await openLane(db)]
})
afterAll(async () => {
  for (const lane of lanes) await lane.end()
  await teardown([app, owner], db)
})

const race = (first: Act, second: Act): Promise<readonly [unknown, unknown]> =>
  raceOn(owner, lanes, first, second)

interface Place extends Firm {
  readonly admin: User
  readonly definition: string
}
async function place(): Promise<Place> {
  const at = await installedFirm(app)
  const admin = await memberOf(app, owner, at, { roles: ['boss'] })
  return { ...at, admin, definition: (await currentDefinition(owner, at.projectId)) ?? '' }
}
const saving = (at: Place, name: string, id = randomUUID(), by = at.admin): Act =>
  call((c) =>
    templateSave(c, by.token, at.projectId, { id, name, definition: at.definition }).then(
      (r) => r.outcome,
    ),
  )
const names = async (accountId: string): Promise<readonly string[]> =>
  (
    await owner.query<{ name: string }>(
      'select name from account_template where account_id = $1 order by name',
      [accountId],
    )
  ).rows.map((r) => r.name)

describe('two savings', () => {
  it('of one name: one of them has it', async () => {
    const at = await place()
    expect(await race(saving(at, 'Aynı Ad'), saving(at, 'Aynı  Ad', undefined, at.boss))).toEqual([
      ...['saved', 'template_name_taken'],
    ])
    expect(await names(at.accountId)).toEqual(['Aynı Ad'])
  })

  it('for the last place: one of them gets it', async () => {
    const at = await place()
    for (let i = 1; i < LIVE_TEMPLATES; i += 1) {
      const name = `Şablon ${String(i)}`
      await templateRow(owner, { accountId: at.accountId, by: at.boss.id, name })
    }
    expect(await race(saving(at, 'Bir'), saving(at, 'İki'))).toEqual([
      ...['saved', 'template_limit_reached'],
    ])
    expect(await names(at.accountId)).toHaveLength(LIVE_TEMPLATES)
  })

  it('the same request twice: one row', async () => {
    const [at, id] = [await place(), randomUUID()]
    expect(await race(saving(at, 'Bir', id), saving(at, 'Bir', id))).toEqual(['saved', 'replayed'])
    expect(await names(at.accountId)).toEqual(['Bir'])
  })

  it('one id in two accounts, which wait for no common account: one of them conflicts', async () => {
    const [at, other, id] = [await place(), await place(), randomUUID()]
    expect(await race(saving(at, 'Bir', id), saving(other, 'Bir', id))).toEqual([
      ...['saved', 'conflict'],
    ])
    expect(await names(other.accountId)).toEqual([])
  })
})

describe('the right is asked again under the lock', () => {
  it.each<[string, (at: Place) => Promise<Act>, string, string]>([
    [
      'the role is taken',
      async (at) => {
        const member = await memberId(owner, at.projectId, at.admin)
        const party = await newParty(app, at, 'client')
        return inScope(at, {}, (c) =>
          memberSet(c, at.boss.token, at.projectId, member, ['viewer'], party),
        )
      },
      'updated',
      'forbidden',
    ],
    [
      'the membership ends',
      async (at) => {
        const member = await memberId(owner, at.projectId, at.admin)
        return inScope(at, {}, (c) => memberDeactivate(c, at.boss.token, at.projectId, member))
      },
      'deactivated',
      'not_found',
    ],
    [
      'the project is deleted',
      (at) =>
        Promise.resolve(
          call((c) =>
            projectDelete(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome),
          ),
        ),
      'deleted',
      'not_found',
    ],
  ])('while it waited %s: nothing is saved', async (_what, first, answer, refused) => {
    const at = await place()
    const [done, saved] = await race(await first(at), saving(at, 'Geç kalan'))
    expect(done).toBe(answer)
    expect(saved).toBe(refused)
    expect(await names(at.accountId)).toEqual([])
  })

  it('saved first, the role is taken afterwards: both happen', async () => {
    const at = await place()
    const member = await memberId(owner, at.projectId, at.admin)
    const taking = inScope(at, {}, (c) => memberDeactivate(c, at.boss.token, at.projectId, member))
    const [saved, taken] = await race(saving(at, 'Yetişen'), taking)
    expect(saved).toBe('saved')
    expect(taken).toBe('deactivated')
    expect(await names(at.accountId)).toEqual(['Yetişen'])
  })
})

describe('starting a project with a template', () => {
  interface Start {
    /** The company with the project that waits for a definition. */
    readonly at: Firm
    readonly template: string
    readonly start: Act
    readonly remove: Act
  }
  /** Thrown to undo everything, as the server does for any answer but success. */
  class Refused extends Error {}

  async function waiting(): Promise<Start> {
    const source = await newFirm(app)
    const saved = { project: { name: 'Kaynak Proje' }, roles: ROLES }
    await install(app, source.boss, source, saved)
    const template = await newTemplate(app, owner, source.boss, source.projectId)
    const at = { ...source, projectId: await newProject(app, source.boss, source.accountId) }
    const document = await namedDocument(owner, at.projectId, template)
    const { token } = at.boss
    const work = inScope(at, {}, async (c) => {
      const lock = await installLock(c, token, at.projectId)
      if (lock.outcome !== 'locked') throw new Refused(lock.outcome)
      if (lock.current_definition_id !== null) throw new Refused('already_installed')
      const { patchId } = await writeInstallRows(c, at.boss, at, document, null, 'template')
      const set = await templateSetDefinition(c, token, at.projectId, patchId, template)
      if (set !== 'activated') throw new Refused(set)
      return (await installRoles(c, token, at.projectId, patchId)).outcome
    })
    const start: Act = (lane, hold) =>
      work(lane, hold).catch((error: unknown) => {
        if (error instanceof Refused) return error.message
        throw error
      })
    const remove = call((c) =>
      templateRemove(c, token, at.accountId, template).then((r) => r.outcome),
    )
    return { at, template, start, remove }
  }
  const versions = async ({ projectId }: Firm): Promise<number> =>
    (await owner.query('select 1 from definition_version where project_id = $1', [projectId])).rows
      .length

  it('while it is removed: started first, both happen', async () => {
    const { at, start, remove } = await waiting()
    expect(await race(start, remove)).toEqual(['granted', 'removed'])
    expect(await currentDefinition(owner, at.projectId)).not.toBeNull()
  })

  it('while it is removed: removed first, nothing of the start stays', async () => {
    const { at, start, remove } = await waiting()
    expect(await race(remove, start)).toEqual(['removed', 'template_gone'])
    expect(await currentDefinition(owner, at.projectId)).toBeNull()
    expect(await versions(at)).toBe(0)
  })

  it('twice in one project: one of them does', async () => {
    const { at, start } = await waiting()
    expect(await race(start, start)).toEqual(['granted', 'already_installed'])
    expect(await versions(at)).toBe(1)
  })
})
