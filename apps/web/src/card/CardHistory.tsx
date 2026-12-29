import type { ReactElement } from 'react'
import { HistoryBody, type HistoryBodyProps } from '../grid/history/HistoryBody.tsx'
import { NamedBox } from './Box.tsx'
import type { RecordOnCard } from './card-lines.ts'
import { foldOf } from './folded-boxes.ts'
import type { CardKit } from './kit.ts'

/** An earlier number in one line; a part of it may be a company that is not told. */
export type EarlierKeys = readonly (readonly (string | { readonly other: true })[])[]

export interface CardHistoryProps extends Omit<HistoryBodyProps, 'context' | 'record' | 'version'> {
  readonly kit: CardKit
  readonly record: RecordOnCard & { readonly previousKeys?: EarlierKeys | undefined }
  /** As the table knows it; null: it has no such row. */
  readonly version: number | null
}

/** The numbers the record had, and under them what was changed in it, by whom and when. */
export function CardHistory({ kit, record, version, ...body }: CardHistoryProps): ReactElement {
  const { context, say, folded } = kit
  const { previousKeys = [] } = record
  const numbers = previousKeys.map((parts) =>
    parts
      .map((part) => (typeof part === 'string' ? part : context.t('grid_old_key_other')))
      .join(' / '),
  )
  return (
    <>
      {numbers.length === 0 ? null : (
        <NamedBox title={say('box_previous')} fold={foldOf(folded, 'previous')}>
          <ul className="record-numbers">
            {numbers.map((number, at) => (
              <li key={`${String(at)} ${number}`}>{number}</li>
            ))}
          </ul>
        </NamedBox>
      )}
      <NamedBox title={say('box_changes')} fold={foldOf(folded, 'changes')}>
        <HistoryBody
          key={record.id}
          {...{ ...body, context }}
          record={record.id}
          // Whoever knows of the later one: the table by what was written in it, the card by what it has read.
          version={Math.max(version ?? 0, record.version)}
        />
      </NamedBox>
    </>
  )
}
