// The two pure parts of the records that have a twin in the database (0026, decision 0019 §3, §5): the comparison of
// keys and the columns that say where a change happened. Asked as the application role inside a project.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { foldKey, readChange, writeChange } from '../../src/index.ts'
import type { ChangeColumns, ChangePlace } from '../../src/index.ts'
import { noPlaces, places, wrongColumns } from '../records/change-places.ts'
import type { Ids } from '../records/change-places.ts'
import { FOLD_CASES } from '../records/fold-cases.ts'
import { openTestDatabase, rowsOf } from './world.ts'
import type { TestDatabase, World } from './world.ts'

let db: TestDatabase
let world: World

beforeAll(async () => {
  db = await openTestDatabase()
  world = await db.project([])
})

afterAll(() => db.close())

describe('qualitek_fold and foldKey', () => {
  it('answer the same examples', async () => {
    const texts = FOLD_CASES.map(({ text }) => text)
    const rows = await db.inScope(world, (tx) =>
      rowsOf<{ folded: string }>(
        tx,
        sql`select qualitek_fold(t) as folded from unnest(${texts}::text[]) with ordinality u (t, n) order by n`,
      ),
    )
    expect(rows.map(({ folded }) => folded)).toEqual(FOLD_CASES.map(({ folded }) => folded))
    expect(rows.map(({ folded }) => folded)).toEqual(texts.map(foldKey))
  })

  it('agree on every character there is, and change 40 of them', async () => {
    const BLOCK = 0x1000
    let changed = 0
    for (let from = 1; from <= 0x10ffff; from += BLOCK) {
      // the halves of a surrogate pair are no characters
      const points = Array.from({ length: BLOCK }, (_v, i) => from + i).filter(
        (cp) => cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff),
      )
      if (points.length === 0) continue
      const [row] = await db.inScope(world, (tx) =>
        rowsOf<{ folded: string }>(
          tx,
          sql`select qualitek_fold(string_agg(chr(c), '' order by n)) as folded
                from unnest(${points}::int[]) with ordinality u (c, n)`,
        ),
      )
      const text = String.fromCodePoint(...points)
      const folded = foldKey(text)
      expect(row?.folded === folded, `from U+${from.toString(16)}`).toBe(true)
      const after = Array.from(folded)
      changed += Array.from(text).filter((letter, i) => letter !== after[i]).length
    }
    expect(changed).toBe(26 + 7 + 7)
  })

  it('does not ask the language of the database', async () => {
    const [row] = await db.asOwner((tx) =>
      rowsOf<{ body: string }>(
        tx,
        sql`select prosrc as body from pg_proc where proname = 'qualitek_fold'`,
      ),
    )
    expect(row?.body).toMatch(/translate/u)
    expect(row?.body).not.toMatch(/lower|collate/iu)
  })
})

/** A record with a link to another one, a table row and an assignment, and the operation that changes them. */
async function changeable(
  tx: ScopedDb,
): Promise<Ids & { recordId: string; operationId: string; otherId: string; partyId: string }> {
  const { accountId, projectId, userId, definitionVersionId } = world
  const at = sql`${accountId}::uuid, ${projectId}::uuid`
  const [recordId, otherId, partyId] = [randomUUID(), randomUUID(), randomUUID()]
  for (const id of [recordId, otherId])
    await sql`insert into record (id, account_id, project_id, type, key, definition_version_id, created_by, updated_by)
              values (${id}::uuid, ${at}, 'job', ${id}, ${definitionVersionId}::uuid, ${userId}::uuid, ${userId}::uuid)`.execute(
      tx,
    )
  await sql`insert into party (id, account_id, project_id, key, name, kind, created_by)
            values (${partyId}::uuid, ${at}, ${partyId}, ${partyId}, 'client', ${userId}::uuid)`.execute(
    tx,
  )
  const added = async (statement: ReturnType<typeof sql>): Promise<string> => {
    const [row] = await rowsOf<{ id: string }>(tx, sql`${statement} returning id`)
    if (row === undefined) throw new Error('not added')
    return row.id
  }
  return {
    ...{ recordId, otherId, partyId },
    operationId: await added(
      sql`insert into operation (account_id, project_id, kind, actor_id, created_by, definition_version_id)
          values (${at}, 'edit', ${userId}::uuid, ${userId}::uuid, ${definitionVersionId}::uuid)`,
    ),
    linkId: await added(
      sql`insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
          values (${at}, ${recordId}::uuid, 'crew', ${otherId}::uuid, ${userId}::uuid)`,
    ),
    rowId: await added(
      sql`insert into record_row (account_id, project_id, record_id, field, row_key, created_by)
          values (${at}, ${recordId}::uuid, 'readings', 'k1', ${userId}::uuid)`,
    ),
    assignmentId: await added(
      sql`insert into record_assignment (account_id, project_id, record_id, party_id, created_by)
          values (${at}, ${recordId}::uuid, ${partyId}::uuid, ${userId}::uuid)`,
    ),
  }
}

/** Old and new value of a change at this place. */
const valuesOf = (
  place: ChangePlace,
  { otherId, partyId }: { readonly otherId: string; readonly partyId: string },
): readonly [unknown, unknown] => {
  switch (place.at) {
    case 'created':
      return [null, true]
    case 'deleted':
      return [false, true]
    case 'ok':
      return [null, { $when: 'x', day: null }]
    case 'link':
    case 'groupLink':
      return [null, { id: otherId, position: 0 }]
    case 'row':
      return [null, { id: place.rowId, position: 0 }]
    case 'assignment':
      return [null, partyId]
    default:
      return [null, 'a']
  }
}

/** Rolled back: the rows of the history could not be taken away again. */
const undone = async (work: (tx: ScopedDb) => Promise<void>): Promise<void> => {
  const stop = new Error('rolled back')
  await db
    .asOwner(async (tx) => {
      await work(tx)
      throw stop
    })
    .catch((error: unknown) => {
      if (error !== stop) throw error
    })
}

describe('where a change happened, in the database', () => {
  const insert = async (
    tx: ScopedDb,
    ids: { readonly recordId: string; readonly operationId: string },
    { path, item, linkId }: ChangeColumns,
    [before, after]: readonly [unknown, unknown],
  ): Promise<ChangeColumns | string> => {
    const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value))
    await sql`savepoint one`.execute(tx)
    try {
      const [row] = await rowsOf<ChangeColumns>(
        tx,
        sql`insert into record_change (account_id, project_id, operation_id, record_id, record_type, path, item,
                                       link_id, old_value, new_value, created_by)
            values (${world.accountId}::uuid, ${world.projectId}::uuid, ${ids.operationId}::uuid,
                    ${ids.recordId}::uuid, 'job', ${path}, ${item}, ${linkId}::uuid, ${json(before)}::jsonb,
                    ${json(after)}::jsonb, ${world.userId}::uuid)
            returning path, item, link_id as "linkId"`,
      )
      return row ?? 'no row'
    } catch (error) {
      await sql`rollback to savepoint one`.execute(tx)
      return String((error as { constraint?: unknown }).constraint)
    }
  }

  it('every form is taken and read back as it was written', async () => {
    await undone(async (tx) => {
      const ids = await changeable(tx)
      for (const [place] of places(ids)) {
        const row = await insert(tx, ids, writeChange(place), valuesOf(place, ids))
        expect(row, place.at).toEqual(writeChange(place))
        expect(readChange(row as ChangeColumns), place.at).toEqual(place)
      }
    })
  })

  it('what is no path is refused by both', async () => {
    await undone(async (tx) => {
      const ids = await changeable(tx)
      for (const [what, columns] of noPlaces(ids))
        expect(await insert(tx, ids, columns, ['a', 'b']), what).toMatch(
          /^record_change_(?:path|member|party)$/u,
        )
    })
  })

  it('what stands beside a path without belonging there is refused by both', async () => {
    await undone(async (tx) => {
      const ids = await changeable(tx)
      for (const [what, columns] of wrongColumns(ids)) {
        // no uuid: the column itself does not take it
        if (columns.linkId === 'k1') continue
        // values that belong to the path, so that only what stands beside it is wrong
        const row = { id: columns.item ?? randomUUID(), position: 0 }
        const value = columns.path === '@assigned_party' ? randomUUID() : row
        const values = { '@created': [null, true], '@deleted': [false, true] }[columns.path]
        const [before = null, after = null] = values ?? [null, value]
        const answer = await insert(tx, ids, columns, [before, after])
        // the id in the value of a table row has to be its item as well, and that is asked first; '@text.' is no path
        expect(answer, what).toMatch(/^record_change_(?:path|place|member)$/u)
      }
    })
  })
})
