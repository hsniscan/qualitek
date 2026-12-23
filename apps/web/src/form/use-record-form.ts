import type { JsonObject } from '@qualitek/engine/records'
import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { RecordFieldError } from '../api/record-refusals.ts'
import type { Locale } from '../messages.ts'
import { useRequestId } from '../projects/form-support.ts'
import {
  fieldsOf,
  isDirty,
  isReady,
  keyOf,
  readDraft,
  sectionOfOne,
  type ReadDraft,
} from './draft.ts'
import type { Draft, Entry, FormDefinition } from './types.ts'
import { useAfterPress } from './use-after-press.ts'
import { isOutcomeUnknown } from './value-reader.ts'

/** What goes to the server; who asks, and which columns the answer shows, the page adds. */
export interface NewRecord {
  /**
   * The same for every attempt at the same values, so an answer that was lost is only asked for again. Changed values
   * are another request about the same record: it is refused if the first one did arrive, and nothing is lost unseen.
   */
  readonly requestId: string
  /** Of the record: made once, when the window is empty, and kept until it is saved. */
  readonly id: string
  readonly values: JsonObject
}

export type SaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly fields?: readonly RecordFieldError[] }

/** Of the attempts so far: the answer of one was lost, or one turned out to have been saved after all. */
export type Unsettled = 'unknown' | 'stored'

export type SaveRecord = (record: NewRecord) => Promise<SaveResult>

/** Where the keyboard goes next; a new object each time, also for the same place. */
export type FocusOn =
  { readonly at: 'start' | 'problem' } | { readonly at: 'section'; readonly index: number }

interface Entered {
  readonly draft: Draft
  /** Fields the person has been in and left: what is wrong there is said. */
  readonly left: ReadonlySet<string>
  /** Saving was tried: everything that is wrong is said. */
  readonly tried: boolean
  /** What the server said of a field, until it is changed. */
  readonly refused: ReadonlyMap<string, string>
  /** Why nothing was saved, as a whole. */
  readonly failure: string | null
}

const NOTHING: Entered = {
  ...{ draft: {}, left: new Set(), tried: false },
  ...{ refused: new Map(), failure: null },
}

export interface RecordForm {
  readonly entered: Entered
  readonly read: ReadDraft
  readonly pending: boolean
  /** The window was emptied after a save, and nothing has been typed since. */
  readonly justSaved: boolean
  readonly unsettled: Unsettled | null
  readonly unfolded: ReadonlySet<number>
  readonly focus: FocusOn | null
  /** What is said to be wrong with a field now. */
  readonly problemOf: (key: string) => string | null
  readonly isReversed: (from: string, to: string) => boolean
  readonly lacksOne: boolean
  readonly change: (key: string, entry: Entry) => void
  readonly leave: (key: string) => void
  readonly unfold: (index: number) => void
  readonly send: (then: 'close' | 'next') => Promise<void>
  readonly isDirty: boolean
}

const without = <T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> =>
  new Map([...map].filter(([one]) => one !== key))

export function useRecordForm(
  locale: Locale,
  form: FormDefinition,
  save: SaveRecord,
  onClose: (mayBeSaved: boolean) => void,
): RecordForm {
  const [entered, setEntered] = useState(NOTHING)
  const [pending, setPending] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [unsettled, setUnsettled] = useState<Unsettled | null>(null)
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(new Set())
  const [focus, setFocus] = useState<FocusOn | null>(null)
  const recordId = useRequestId()
  const requestId = useRequestId()
  const afterPress = useAfterPress()
  // Not the state: a second press can come before it is drawn.
  const running = useRef(false)
  const { draft, left, tried, refused } = entered
  const read = useMemo(() => readDraft(form, draft, locale), [form, draft, locale])

  /** `also`: a section that is wrong as a whole; -1: none. */
  const showProblems = (keys: Iterable<string>, also = -1): void => {
    const wrong = new Set(keys)
    const closed = form.sections.flatMap(({ fields }, index) =>
      index === also || fields.some((field) => wrong.has(keyOf(field))) ? [index] : [],
    )
    setUnfolded((open) => new Set([...open, ...closed]))
    setFocus({ at: 'problem' })
  }

  const refuse = (code: string, fields: readonly RecordFieldError[] = []): void => {
    const known = new Set(fieldsOf(form).map(keyOf))
    const here = fields
      .map((field) => [keyOf(field), field.code] as const)
      .filter(([key]) => known.has(key))
    const isClosed = fields.some((field) => field.code === 'closed_to_you')
    // the values are marked only if they stand here; that a number is taken is true wherever it comes from,
    // and trying the same again would not help
    const isElsewhere = fields.length > 0 && here.length === 0
    const notHere = isElsewhere && code !== 'key_taken' ? 'not_saved' : code
    const failure = isClosed ? 'closed_to_you' : notHere
    setEntered((last) => ({ ...last, refused: new Map(here), failure }))
    // it stays so: a later refusal says nothing about the attempt before it
    if (code === 'id_taken') setUnsettled('stored')
    // the same id would be refused for ever
    else if (code === 'request_taken') requestId.renew()
    else if (isOutcomeUnknown(code)) setUnsettled('unknown')
    showProblems(here.map(([key]) => key))
  }

  const send = async (then: 'close' | 'next'): Promise<void> => {
    // A second press, or a key held down: the one before it was saved, and there is nothing new yet.
    if (running.current || justSaved) return
    if (!isReady(read)) {
      setEntered((last) => ({ ...last, tried: true, failure: null }))
      showProblems(read.problems.keys(), read.saysNothing ? sectionOfOne(form) : -1)
      return
    }
    running.current = true
    setPending(true)
    setEntered((last) => ({ ...last, refused: new Map(), failure: null }))
    const { values } = read
    const result = await save({
      requestId: requestId.current(JSON.stringify(values)),
      ...{ id: recordId.current(), values },
    }).catch((): SaveResult => ({ ok: false, code: 'unknown_error' }))
    if (!result.ok) {
      running.current = false
      setPending(false)
      refuse(result.code, result.fields)
      return
    }
    requestId.renew()
    recordId.renew()
    // Still running: until the page has taken the window away, nothing more is sent from it.
    if (then === 'close') {
      onClose(false)
      return
    }
    // At once: a press before it is drawn would send what is saved already, as another record.
    flushSync(() => {
      setEntered(NOTHING)
      setPending(false)
      setUnsettled(null)
      setJustSaved(true)
      setFocus({ at: 'start' })
    })
    running.current = false
  }

  return {
    ...{ entered, read, pending, justSaved, unsettled },
    ...{ unfolded, focus, send },
    isDirty: isDirty(draft),
    problemOf: (key) =>
      refused.get(key) ?? (tried || left.has(key) ? (read.problems.get(key) ?? null) : null),
    isReversed: (from, to) =>
      read.reversed.has(from) && (tried || (left.has(from) && left.has(to))),
    lacksOne: tried && read.saysNothing,
    change: (key, entry) => {
      // What is on its way is what stands here.
      if (running.current) return
      setJustSaved(false)
      setEntered((last) => ({
        ...last,
        draft: { ...last.draft, [key]: entry },
        refused: without(last.refused, key),
      }))
    },
    leave: (key) => {
      afterPress(() => {
        setEntered((last) =>
          last.left.has(key) ? last : { ...last, left: new Set([...last.left, key]) },
        )
      })
    },
    unfold: (index) => {
      setUnfolded((open) => new Set([...open, index]))
      setFocus({ at: 'section', index })
    },
  }
}
