/** What every answer of a comparison says of its row, whatever record it is (contract.ts). Pure. */
import type { JsonValue } from '@qualitek/definition'
import type { RecordModel } from '../model/types.ts'
import type { Numbered } from './compare-numbers.ts'
import type { OwnFound } from './compare-own.ts'
import type { FileRow } from './compare-rows.ts'
import type { CompareAnswer, ImportFieldError, ImportRowCode } from './contract.ts'

export const common = (row: FileRow): Pick<CompareAnswer, 'row' | 'links' | 'many' | 'doubts'> => ({
  row: row.row,
  links: {
    // what the record of an own row points to is no part of the row
    ...Object.fromEntries([...row.links].filter(([path]) => row.cells.has(path))),
    // some of the links would look like all the cell says
    ...Object.fromEntries([...row.lists].filter(([path]) => !row.many.has(path))),
  },
  many: [...row.many].flatMap(([path, all]) => all.map((one) => ({ path, ...one }))),
  doubts: [],
})
export const refused = (
  row: FileRow,
  code: ImportRowCode,
  fields: readonly ImportFieldError[] = [],
): CompareAnswer => ({ ...common(row), texts: {}, kept: [], is: 'refused', code, fields })

/** The company told with a record; `sees`: the person sees the field that says it, there. */
export const whose = (
  { partyField }: RecordModel,
  sees: (path: string) => boolean,
  party: (field: string) => JsonValue | undefined,
): Pick<Extract<CompareAnswer, { readonly is: 'new' }>, 'party'> => {
  if (partyField === null) return {}
  const id = sees(partyField) ? party(partyField) : null
  return { party: typeof id === 'string' ? id : null }
}

/** A row and the record it is. */
export interface Pointed {
  readonly row: FileRow
  /** Null: of an own row nobody had to ask for it. */
  readonly number: Numbered | null
  readonly id: string
  /** `mark`: of an own row; its number was not touched, or is the one the record has today. */
  readonly by: 'number' | 'former' | 'choice' | 'mark'
  /** Of an own row that changes the record of its mark. */
  readonly own?: OwnFound
  /** An upload of the same file has opened the record: of an own row that was copied. */
  readonly fromFile?: Pick<OwnFound, 'empty' | 'touched' | 'again'>
  /** Of an own row that goes to a record of another mark: what was deleted in it. */
  readonly clears?: readonly string[]
  /** Parts of the number in the file that the record does not get. */
  readonly kept?: CompareAnswer['kept']
}
