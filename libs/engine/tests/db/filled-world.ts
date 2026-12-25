/** What the tests of rule-filled values do again and again: a project with the types of filled-types.ts, asked in short. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { randomUUID } from 'node:crypto'
import { applyFills, compileRecords, countFills } from '../../src/index.ts'
import type { AppliedFills, FillsCount, Undid, Wrote } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
import { FILLED_DEFINITION } from '../records/filled-types.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { Work, WriteDatabase, WriteProject, Writer } from './write-world.ts'

/** A request of this person that puts the rules of the table to the records that stand. */
export const applying =
  (
    seen: string,
    { requestId = randomUUID(), table = 'norm', person = '' } = {},
  ): Work<AppliedFills> =>
  (tx, writer) =>
    applyFills(tx, writer, {
      ...{ table, seen, requestId, person: person === '' ? writer.userId : person },
    })
export const counting =
  (table = 'norm'): Work<FillsCount | null> =>
  (tx, writer) =>
    countFills(tx, writer, table)

/** 'seam 3 kept 1, ...', 'too many' or 'nothing to say'. */
export const countText = (count: FillsCount | null): string => {
  if (count === null) return 'nothing to say'
  if ('tooMany' in count) return 'too many'
  return count.types
    .map(({ type, changes, kept }) => `${type} ${String(changes)} kept ${String(kept)}`)
    .join(', ')
}

export const usedOf = (
  count: FillsCount | null,
  type = 'seam',
): Readonly<Record<string, number>> => {
  const types = count !== null && 'types' in count ? count.types : []
  const used = types.find((one) => one.type === type)?.used ?? []
  return Object.fromEntries(used.map(({ id, records }) => [id, records]))
}

const MODELS = compileRecords(FILLED_DEFINITION)
/** The rules that hold for every record, whatever wrote it. */
export const brokenIn = (db: WriteDatabase, project: WriteProject): Promise<readonly string[]> =>
  brokenRules(db.owner, project, MODELS)

export const openFilledDatabase = (
  definition: JsonObject = FILLED_DEFINITION,
): Promise<WriteDatabase> => openWriteDatabase(definition)

const at = (data: JsonValue | undefined, ...path: string[]): JsonValue | null =>
  path.reduce<JsonValue | null>((of, key) => (of as JsonObject | null)?.[key] ?? null, data ?? null)

/** A text or a number, as it stands there. */
const textOf = (value: JsonValue | null): string =>
  typeof value === 'string' ? value : value === null ? '-' : JSON.stringify(value)

export interface FilledProject {
  readonly at: WriteProject
  readonly boss: Writer
  /** Writes them and gives the operation; whatever is refused is a mistake of the test. */
  readonly did: (rows: readonly RequestRow[], who?: Writer) => Promise<string>
  /** A row of the rule table. */
  readonly norm: (values: object) => Promise<string>
  readonly seam: (values?: object, who?: Writer) => Promise<string>
  /** Changes a record as it stands. */
  readonly set: (id: string, changes: object, who?: Writer) => Promise<string>
  readonly send: (rows: readonly RequestRow[], who?: Writer) => Promise<Wrote>
  readonly undo: (operation: string, who?: Writer) => Promise<string>
  readonly count: (who?: Writer) => Promise<string>
  /** Row of the rule table -> how many seams have a value of it. */
  readonly used: (who?: Writer) => Promise<Readonly<Record<string, number>>>
  /** Puts the rules of today to the records that stand and gives the operation. */
  readonly apply: (who?: Writer) => Promise<string>
  /** 'size 4 | flat 100 - | w1 10 N-1': what the record holds. */
  readonly state: (id: string) => Promise<string>
  /** 'flat 100>10 engine' of every change an operation made to a value. */
  readonly history: (operation: string | null) => Promise<readonly string[]>
}

let count = 0

/** The operation of the last undoing: 'code path[item], ...' of what stays is given with it. */
export const stayed = new Map<string, string>()
/** The same of each record by its id. */
export const stayedOf = new Map<string, ReadonlyMap<string, string>>()

export async function filledProject(db: WriteDatabase): Promise<FilledProject> {
  const project = await db.project()
  const boss = await db.person(project, ['opener'])
  const send: FilledProject['send'] = (rows, who = boss) => db.write(project, who, opening(rows))
  const did: FilledProject['did'] = async (rows, who = boss) => {
    const wrote = await send(rows, who)
    const refused = refusalsOf(wrote)
    if (refused.length > 0) throw new Error(refused.join('; '))
    return writtenOf(wrote).operationId ?? 'nothing'
  }
  const one = async (type: string, values: object, who?: Writer): Promise<string> => {
    const made = row(type, values)
    await did([made], who)
    return made.id
  }
  const typeOf = async (id: string): Promise<{ type: string; version: number }> =>
    recordOf(db.owner, id)
  return {
    ...{ at: project, boss, did, send },
    norm: (values) => one('norm', values),
    seam: (values = {}, who) => {
      count += 1
      return one('seam', { seam_no: `S${String(count)}`, ...values }, who)
    },
    set: async (id, changes, who) => {
      const { type, version } = await typeOf(id)
      return did([changed(type, id, version, changes)], who)
    },
    undo: async (operation, who = boss) => {
      const undid: Undid = await db.write(project, who, undoing(operation))
      if (undid.outcome !== 'reverted') return undid.outcome
      const id = undid.operationId ?? 'nothing'
      const told = undid.skipped.map(({ code, fields }) =>
        [
          code,
          fields
            .map(({ path, item }) => (item === undefined ? path : `${path}[${item}]`))
            .join(','),
        ].join(' '),
      )
      stayed.set(id, told.join('; '))
      stayedOf.set(id, new Map(undid.skipped.map((one, i) => [one.id, told[i] ?? ''])))
      return id
    },
    count: async (who = boss) => countText(await db.write(project, who, counting())),
    used: async (who = boss) => usedOf(await db.write(project, who, counting())),
    apply: async (who = boss) => {
      const count = await db.write(project, who, counting())
      const applied = await db.write(project, who, applying(count?.seen ?? ''))
      return applied.outcome === 'applied' ? (applied.operationId ?? 'nothing') : applied.outcome
    },
    state: async (id) => {
      const { data } = await recordOf(db.owner, id)
      const pair = (name: string, value: JsonValue | null, no: JsonValue | null): string[] =>
        value === null && no === null ? [] : [`${name} ${textOf(value)} ${textOf(no)}`]
      return [
        `size ${textOf(at(data, 'size'))}`,
        ...pair('flat', at(data, 'flat'), at(data, 'flat_rule')),
        ...['w1', 'w2', 'w_old'].flatMap((item) =>
          pair(item, at(data, 'looks', item, 'share'), at(data, 'looks', item, 'share_rule')),
        ),
      ].join(' | ')
    },
    history: async (operation) => {
      const { rows } = await db.owner.query<{
        path: string
        item: string | null
        old: JsonValue
        now: JsonValue
        by_engine: boolean
      }>(
        `select path, item, old_value as old, new_value as now, by_engine from record_change
          where operation_id::text = $1 and path not like '@%' order by path, item`,
        [operation],
      )
      return rows.map(
        ({ path, item, old, now, by_engine }) =>
          `${path}${item === null ? '' : `[${item}]`} ${textOf(old)}>${textOf(now)}${by_engine ? ' engine' : ''}`,
      )
    },
  }
}
