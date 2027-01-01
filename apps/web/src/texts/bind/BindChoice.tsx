import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import type { BindCandidate, BindCheck } from '../../api/bind-schema.ts'
import type { FieldOptions } from '../../api/records-client.ts'
import type { TextGroup } from '../../api/texts-schema.ts'
import type { CellContext } from '../../grid/cell-value.ts'
import type { GridColumn } from '../../grid/types.ts'
import { OptionLine } from '../../grid/write/editors/OptionLine.tsx'
import { labelText } from '../../ui/show.ts'
import { bindText, type BindMessageKey } from './messages-bind.ts'
import { RecordSearch } from './RecordSearch.tsx'

export interface BindChoiceProps {
  readonly context: CellContext
  readonly column: GridColumn
  readonly group: TextGroup
  /** What the table is called. */
  readonly table: string
  readonly found: BindCheck
  readonly chosen: string | null
  /** The one they have looked for is not there any more. */
  readonly isGone: boolean
  readonly search: (typed: string) => Promise<FieldOptions | null>
  readonly onChosen: (id: string) => void
  /** One that is none of the candidates: what can be told of it is asked first. False: it is not there. */
  readonly onSearched: (id: string) => Promise<boolean>
  /** The record is opened with the number of the cells; null: not by this person, or not from this text. */
  readonly onOpen: (() => void) | null
}

/** "Hangi kayda?": those the text may mean, and the way to any other. */
export function BindChoice(props: BindChoiceProps): ReactElement {
  const { context, column, group, table, found, chosen, isGone, search } = props
  const { locale } = context
  const say = (key: BindMessageKey, params?: Readonly<Record<string, string>>): string =>
    bindText(locale, key, params)
  const id = useId()
  const [isSearching, setIsSearching] = useState(false)
  /** They have looked for it: it is where they go on. */
  const [sought, setSought] = useState<string | null>(null)
  const list = useRef<HTMLFieldSetElement>(null)
  const { candidates, describe, more, total, items, opens } = found
  /** What is there may be meant: then none is opened beside it. That of another company may not be. */
  const isMissing = more || candidates.every(({ otherParty }) => otherParty)
  const onOpen = isMissing ? props.onOpen : null
  useEffect(() => {
    if (sought === null) return
    const [first] = list.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []
    first?.focus()
  }, [sought])

  const isFirmTold = describe?.columns.some(({ type }) => type === 'party') === true
  /** Null: the line says it already, or there is none to be told. */
  const firmOf = ({ party, label }: BindCandidate): string | null =>
    isFirmTold || party === null || label.includes(party.name) ? null : party.name
  const typeName = labelText(column.write?.opens?.label ?? {}, locale, '')
  const named = typeName === '' && column.write?.slot === undefined ? column.name : undefined
  const type = typeName === '' ? labelText(named ?? {}, locale, '') : typeName
  const warningOf = ({ party, otherParty }: BindCandidate): string | null =>
    otherParty
      ? say(type === '' ? 'other_firm_record' : 'other_firm', {
          ...{ type, table, theirs: party?.name ?? '', ours: group.party?.name ?? '' },
        })
      : null
  return (
    <>
      {total > items.length ? (
        <p>{say('most', { n: items.length.toLocaleString(locale) })}</p>
      ) : null}
      {candidates.length === 0 ? (
        <p role="status">{say(onOpen === null ? 'none' : 'none_open')}</p>
      ) : (
        <fieldset ref={list} className="bind-choices">
          <legend>{say('which')}</legend>
          {candidates.map((one) => {
            const warning = warningOf(one)
            const firm = firmOf(one)
            const warningId = `${id}-${one.id}`
            return (
              <div key={one.id} className="bind-choice">
                <label>
                  <input
                    type="radio"
                    name={id}
                    checked={one.id === chosen}
                    aria-describedby={warning === null ? undefined : warningId}
                    onChange={() => {
                      props.onChosen(one.id)
                    }}
                  />
                  <OptionLine {...{ context, describe }} option={one} />
                  {firm === null ? null : <span>{firm}</span>}
                </label>
                {warning === null ? null : (
                  <p id={warningId} className="bind-warning">
                    {warning}
                  </p>
                )}
              </div>
            )
          })}
        </fieldset>
      )}
      {more ? <p>{say('more')}</p> : null}
      {isGone ? <p role="alert">{say('not_there')}</p> : null}
      {isSearching ? (
        <RecordSearch
          {...{ context }}
          ask={search}
          onChoose={(record) => {
            void props.onSearched(record).then((isThere) => {
              if (!isThere) return
              setIsSearching(false)
              setSought(record)
            })
          }}
        />
      ) : (
        <div>
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              setSought(null)
              setIsSearching(true)
            }}
          >
            {say('other')}
          </button>
        </div>
      )}
      {onOpen === null ? null : (
        <div>
          <button type="button" className="button-secondary" onClick={onOpen}>
            {say('open_as', { type: labelText(opens?.label ?? {}, locale, '') })}
          </button>
        </div>
      )}
    </>
  )
}
