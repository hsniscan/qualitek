/** A list as a file has one: joints on sheets, pieces and lanes, with seals and papers. Made up, no name is a real one. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import { compareRows, importingAccess, operationOfRun } from '../../src/index.ts'
import type { Cell, CompareAnswer, CompareParts, CompareRequest } from '../../src/index.ts'
import { f, RECORDS } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { opening, writtenOf } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'
import type { RequestRow } from '../../src/index.ts'

const label = { tr: 'x', en: 'x' }
const typeOf = (key: string[], fields: object, more: object = {}): JsonValue =>
  ({ label, module: 'jobs', key, fields, ...more }) as unknown as JsonValue
const all = ['read', 'create', 'update', 'delete', 'import']
const types = ['lane', 'sheet', 'piece', 'seal', 'paper']
const every = (rights: string[]): object => Object.fromEntries(types.map((type) => [type, rights]))
const number = f('text', { required: true })
/** Whoever has a joint on one of these sees it. */
const throughJoint = (link: string): object => ({
  party_access: { via: [{ link: [`joint.${link}`], party: 'firm', scopes: ['own'] }] },
})
const owned = { party_field: 'owner' }
/** Everybody but 'renamed_by_others'. */
const NUMBERING = ['loader', 'no_firm', 'no_bin', 'helper', 'own_loader', 'opener']

export const COMPARE_DEFINITION: JsonObject = change(
  RECORDS,
  { at: ['record_types', 'lane'], set: typeOf(['lane_no'], { lane_no: number }) },
  {
    at: ['record_types', 'sheet'],
    set: typeOf(['sheet_no'], { sheet_no: number }, throughJoint('sheet')),
  },
  {
    at: ['record_types', 'piece'],
    set: typeOf(['sheet', 'piece_no'], { sheet: f('link', { to: 'sheet' }), piece_no: number }),
  },
  {
    at: ['record_types', 'seal'],
    set: typeOf(['owner', 'seal_no'], { owner: f('party'), seal_no: number }, owned),
  },
  {
    at: ['record_types', 'paper'],
    set: typeOf(['paper_no'], { owner: f('party'), paper_no: number }, owned),
  },
  {
    at: ['record_types', 'joint'],
    set: typeOf(
      ['sheet', 'piece', 'joint_no'],
      {
        joint_no: f('text', { required: true, editable_by: NUMBERING }),
        firm: f('party'),
        lane: f('link', { to: 'lane' }),
        sheet: f('link', { to: 'sheet' }),
        piece: f('link', { to: 'piece', editable_by: NUMBERING }),
        paper: f('link', { to: 'paper' }),
        seals: f('link', { to: 'seal', many: true, max: 3, slots: true }),
        made_on: f('date'),
        kind: f('choice', { options: 'colours', required: true }),
        size: f('number', { max: 60 }),
        secret: f('text'),
        outcome: f('text'),
        shades: f('choice', { options: 'colours', many: true }),
      },
      { party_field: 'firm', key_history: true },
    ),
  },
  {
    at: ['imports'],
    set: {
      joints: {
        label,
        record_type: 'joint',
        mode: 'upsert',
        match: ['joint_no'],
        columns: {},
        stand_in: { sheet: 'lane' },
      },
      joints_only: {
        label,
        record_type: 'joint',
        mode: 'update',
        match: ['joint_no'],
        columns: {},
      },
    },
  },
  { at: ['roles', 'loader'], set: role({ records: { ...every(all), joint: all } }) },
  {
    at: ['roles', 'no_bin'],
    set: role({
      records: { ...every(['read']), joint: ['read', 'create', 'update', 'import'] },
      hidden_fields: { joint: ['secret'] },
    }),
  },
  {
    at: ['roles', 'helper'],
    set: role({
      party_scope: 'own',
      records: { ...every(['read']), joint: ['read', 'update', 'import'] },
    }),
  },
  // everything, but not whose it is
  {
    at: ['roles', 'no_firm'],
    set: role({
      records: { ...every(['read']), joint: all },
      hidden_fields: { joint: ['firm'] },
    }),
  },
  // everything, of their own company
  {
    at: ['roles', 'own_loader'],
    set: role({ party_scope: 'own', records: { ...every(['read']), joint: all } }),
  },
  // opens and sees every one, changes none, and does not see what came of it
  {
    at: ['roles', 'opener'],
    set: role({
      records: { ...every(['read']), joint: ['read', 'create', 'import'] },
      hidden_fields: { joint: ['outcome', 'paper'] },
    }),
  },
  // may not change what a joint is called by
  {
    at: ['roles', 'renamed_by_others'],
    set: role({ records: { ...every(['read']), joint: all } }),
  },
  // half of an upload each
  {
    at: ['roles', 'half_import'],
    set: role({ records: { ...every(['read']), joint: ['read', 'import'] } }),
  },
  {
    at: ['roles', 'half_write'],
    set: role({ records: { ...every(['read']), joint: ['read', 'create', 'update'] } }),
  },
  {
    at: ['roles', 'viewer'],
    set: role({ records: { ...every(['read']), joint: ['read', 'import'] } }),
  },
)

export const PARTS: CompareParts = {
  importingAccess,
  mayReplace: () => true,
  operationOf: operationOfRun,
  openMark: () => null,
}

export const ref = (text: string): Cell => ({ ref: text })
export const val = (value: JsonValue): Cell => ({ value })
export type Cells = Readonly<Record<string, Cell>>

export interface Desk {
  readonly db: WriteDatabase
  readonly at: WriteProject
  readonly who: Writer
}
export const put = async (
  { db, at, who }: Desk,
  ...rows: RequestRow[]
): Promise<{ readonly operationId: string | null }> => {
  const wrote = writtenOf(await db.write(at, who, opening(rows)))
  if (wrote.refused.length > 0) throw new Error(JSON.stringify(wrote.refused))
  return wrote
}
export const compared = async (
  { db, at, who }: Desk,
  cells: readonly (Cells & { readonly as?: never })[],
  more: Partial<CompareRequest> & { readonly as?: string } = {},
  parts: Partial<CompareParts> = {},
): Promise<readonly CompareAnswer[]> => {
  const { as = null, ...request } = more
  const rows = cells.map((one, n) => ({ row: n + 1, as, cells: one }))
  const asked = { importId: 'joints', runId: null, opens: [], standIn: {}, rows, ...request }
  const answer = await db.write(at, who, (tx: ScopedDb, writer) =>
    compareRows(tx, writer, { type: 'joint', file: asked }, { ...PARTS, ...parts }),
  )
  if (!answer.ok) throw new Error(answer.code)
  return answer.rows
}
