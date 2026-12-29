import { foldKey } from '@qualitek/engine/records'
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import type { CellEditorProps } from '../../writing.ts'
import type { CellOption } from '../cell-names.ts'
import { cellWrites, columnName } from '../cell-writes.ts'
import { EditPlace } from '../EditPlace.tsx'
import {
  changeText,
  knownBy,
  nameKey,
  NOTHING_SAID,
  turned,
  type LinkChange,
  type ListDraft,
} from '../link-change.ts'
import { cellsText } from '../messages-cells.ts'
import { useCellEdit, type Box } from '../use-cell-edit.ts'
import { useFrame } from '../use-frame.ts'
import { ListNote } from './NameEditor.tsx'
import { OptionLine } from './OptionLine.tsx'
import { useCellList } from './use-cell-list.ts'

/** A record that is linked now, or will be. */
interface Line {
  readonly key: string
  readonly name: string
  /** Not there, or empty: the server is still to say whom the name means. */
  readonly id?: string
  /** It goes. */
  readonly isOut: boolean
  /** It comes. */
  readonly isNew: boolean
}

/** Of each line, in pixels: with a mouse, and with a finger. */
const HEIGHTS = [36, 48] as const
/** So many of a long list are drawn, some of them over what is seen. */
const DRAWN = 30
const OVER = 8

/**
 * A cell with more links than a box takes, on the card of its record (decision 0032, "Parça T"): the box finds one, to be
 * added or among those that are there, and every line says what a press does with it. Nothing goes before it is saved.
 */
export function LinksEditor(props: CellEditorProps): ReactElement {
  const { context, column, record, start } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const { anchor: box, frame } = useFrame<HTMLInputElement>()
  const edit = useCellEdit(props, box)
  const draft = edit.links ?? NOTHING_SAID
  // Each time anew: what was on its way when the list was opened may have been refused since.
  const change = writes.changeOf(record, column, draft)
  const [search, setSearch] = useState(draft.typed)
  const [marked, setMarked] = useState<string | null>(null)
  const [first, setFirst] = useState(0)
  const ownRef = useRef<HTMLUListElement>(null)
  const pressed = useRef<string | null>(null)
  const height = HEIGHTS[start.isSheet === true ? 1 : 0]

  const asked = search.trim()
  const { list, isOwn } = useCellList(props, asked)
  const stands = writes.linkedIn(record, column)
  const out = new Set(change.removed.map(nameKey))
  const lines = [
    ...change.added.map((one) => ({ ...one, key: nameKey(one), isNew: true })),
    ...stands.map(({ id, name }) => ({
      ...{ id, key: nameKey({ id, name }), isNew: false },
      name: name ?? context.t('grid_unshown'),
    })),
  ].map((one): Line => ({ ...one, isOut: !one.isNew && out.has(one.key) }))
  const own = lines.filter(({ name }) => foldKey(name).includes(foldKey(asked)))
  const found: readonly CellOption[] =
    asked !== '' && list.is === 'read'
      ? list.found.options.filter(({ id }) => !lines.some((one) => one.id === id))
      : []
  const keys = [...found.map(({ id }) => id), ...own.map(({ key }) => key)]
  const markedAt = marked === null ? -1 : keys.indexOf(marked)

  const put = (next: ListDraft): void => {
    edit.change(changeText(writes.changeOf(record, column, next)), { change: next })
  }
  useLayoutEffect(() => {
    const said = knownBy(draft.said, stands)
    if (said !== draft.said) put({ ...draft, said })
  })
  /** What was typed to find it has done its work. */
  const add = ({ id, label }: CellOption): void => {
    if (isOwn) put({ said: [{ id, name: label, isThere: true }, ...draft.said], typed: '' })
  }
  const turn = (line: Line): void => {
    const { id = '', name, isOut } = line
    const word = { ...(id === '' ? {} : { id }), name, isThere: isOut }
    const changeOf = (next: ListDraft): LinkChange => writes.changeOf(record, column, next)
    put({ said: turned(draft.said, word, stands, changeOf), typed: '' })
  }
  const press = (key: string): void => {
    const option = found.find(({ id }) => id === key)
    const line = own.find((one) => one.key === key)
    if (option !== undefined) add(option)
    else if (line !== undefined) turn(line)
  }

  const goTo = (at: number): void => {
    setMarked(keys[at] ?? null)
    const [element, place] = [ownRef.current, at - found.length]
    if (element === null || place < 0) return
    const { scrollTop, clientHeight } = element
    const top = Math.min(scrollTop, place * height)
    element.scrollTop = Math.max(top, (place + 1) * height - clientHeight)
    setFirst(Math.floor(element.scrollTop / height))
  }
  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    const { key } = event
    const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    const isTaken = isPlain && (step !== 0 || (key === ' ' && markedAt >= 0))
    if (!isTaken) {
      edit.onKeyDown(event)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (step === 0) press(keys[markedAt] ?? '')
    // Up from the first one: back to the text, and nothing is marked.
    else goTo(Math.min(markedAt + step, keys.length - 1))
  }

  const listId = useId()
  const idOf = (key: string): string => `${listId}-${key}`
  /** A line may have come to lie under the finger since it was put there. */
  const pressing = (key: string): Pick<ComponentProps<'li'>, 'onPointerDown' | 'onClick'> => ({
    onPointerDown: () => {
      pressed.current = key
    },
    onClick: ({ detail }) => {
      if (detail === 0 || pressed.current === key) press(key)
    },
  })
  const from = Math.max(0, Math.min(first - OVER, own.length - DRAWN))
  const drawn = own.slice(from, from + DRAWN)
  const isMarked = (key: string): string | undefined => (marked === key ? 'is-marked' : undefined)
  const said = { added: change.added.length, removed: change.removed.length }

  return (
    <EditPlace
      of={props}
      edit={edit}
      list={{
        ...{ anchor: box, frame },
        how: [cellsText(locale, 'how_links'), cellsText(locale, 'how_links_touch')],
        body: (
          <>
            <div
              id={listId}
              role="listbox"
              aria-multiselectable
              aria-label={cellsText(locale, 'options', { column: columnName(column, context) })}
            >
              {found.length === 0 ? null : (
                <>
                  <p className="link-title" aria-hidden="true">
                    {cellsText(locale, 'links_found')}
                  </p>
                  <ul
                    role="group"
                    className="link-found"
                    aria-label={cellsText(locale, 'links_found')}
                    aria-busy={!isOwn}
                  >
                    {found.map((option) => (
                      <li
                        key={option.id}
                        id={idOf(option.id)}
                        role="option"
                        aria-selected={false}
                        className={isMarked(option.id)}
                        {...pressing(option.id)}
                      >
                        <OptionLine
                          {...{ context, option }}
                          describe={list.is === 'read' ? list.found.describe : undefined}
                        />
                        <span className="link-act">{cellsText(locale, 'link_add')}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {own.length === 0 ? null : (
                <>
                  <p className="link-title" aria-hidden="true">
                    {cellsText(locale, 'links_there')}
                  </p>
                  <ul
                    ref={ownRef}
                    role="group"
                    className="link-own"
                    aria-label={cellsText(locale, 'links_there')}
                    onScroll={({ currentTarget }) => {
                      setFirst(Math.floor(currentTarget.scrollTop / height))
                    }}
                  >
                    {/* Only what is in sight is drawn: there may be a thousand. */}
                    <li role="presentation" style={{ height: from * height }} />
                    {drawn.map(({ key, name, isOut, isNew }, at) => (
                      <li
                        key={key}
                        id={idOf(key)}
                        role="option"
                        aria-selected={!isOut}
                        aria-posinset={from + at + 1}
                        aria-setsize={own.length}
                        className={[
                          ...(marked === key ? ['is-marked'] : []),
                          ...(isOut ? ['is-out'] : []),
                          ...(isNew ? ['is-new'] : []),
                        ].join(' ')}
                        style={{ height }}
                        {...pressing(key)}
                      >
                        <b>{name}</b>
                        <span className="link-act">
                          {cellsText(locale, isOut ? 'link_back' : 'link_out')}
                        </span>
                      </li>
                    ))}
                    <li
                      role="presentation"
                      style={{ height: (own.length - from - drawn.length) * height }}
                    />
                  </ul>
                </>
              )}
            </div>
            {asked === '' ? null : (
              <ListNote {...{ list, locale }} ground={writes.groundOf(column)} />
            )}
            {writes.hidesSome(record, column) ? (
              <p className="cell-list-none">{cellsText(locale, 'links_hidden')}</p>
            ) : null}
            <p role="status" className="link-changed">
              {said.added + said.removed === 0 ? '' : cellsText(locale, 'links_changed', said)}
            </p>
          </>
        ),
      }}
    >
      <input
        ref={box}
        data-editor=""
        className="cell-box"
        type="text"
        role="combobox"
        aria-label={columnName(column, context)}
        aria-expanded={keys.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={markedAt === -1 ? undefined : idOf(keys[markedAt] ?? '')}
        aria-invalid={writes.problemAt(record, column) === null ? undefined : true}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={search}
        onChange={({ currentTarget: { value } }) => {
          setSearch(value)
          setMarked(null)
          setFirst(0)
          if (ownRef.current !== null) ownRef.current.scrollTop = 0
          put({ ...draft, typed: value.trim() })
        }}
        onKeyDown={onKeyDown}
        onPaste={edit.onPasteOne}
        onBlur={edit.onBlur}
      />
    </EditPlace>
  )
}
