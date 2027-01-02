import type { JsonObject } from '@qualitek/engine/records'
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import type { RecordFieldError } from '../api/record-refusals.ts'
import { linksAt, ownLinkEdit } from '../grid/write/cell-spot.ts'
import { isNamed } from '../grid/write/cell-names.ts'
import type { GridColumn } from '../grid/types.ts'
import { pathOf } from '../grid/marks/marks.ts'
import { isOutrun } from '../grid/write/asked.ts'
import type { Locale } from '../messages.ts'
import { useRequestId } from '../projects/form-support.ts'
import {
  fieldsOf,
  isDirty,
  isEmptyEntry,
  isReady,
  keyOf,
  readDraft,
  sectionOfOne,
  type ReadDraft,
} from './draft.ts'
import { lockedForm, type WindowLock } from './locked.ts'
import type { ChangeRun, ChangeSeen, ChangesIn } from './change-run.ts'
import {
  formOver,
  isEmptyValue,
  isSameEntry,
  markOf,
  standsAt,
  standsIn,
  type Mark,
  type Stands,
} from './over-record.ts'
import { formText } from './messages-form.ts'
import { NamesIn } from './find-names.ts'
import { entryOfNames, namesIn } from './named-entry.ts'
import { shownValue } from './shown-value.ts'
import type { Draft, Entry, FormDefinition, FormField } from './types.ts'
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

/** Of a window over a record that is there: the record, and what is sent of it. */
export interface Changing {
  readonly run: Pick<ChangeRun, 'take' | 'save' | 'typed'>
  readonly seen: ChangeSeen
}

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
  /** The text an upload has left, by its field: they agreed that it goes with what they have chosen. */
  readonly agreed: ReadonlyMap<string, string>
}

const NOTHING: Entered = {
  ...{ draft: {}, left: new Set(), tried: false },
  ...{ refused: new Map(), failure: null, agreed: new Map() },
}

export interface RecordForm {
  /** As this person has it over the record; of a new one as it was given. */
  readonly form: FormDefinition
  readonly entered: Entered
  /** What stands in the boxes: what was typed, over what stands in the record. */
  readonly draft: Draft
  /** Of a record that is there, once it was read. */
  readonly stands: Stands | null
  readonly read: ReadDraft
  readonly pending: boolean
  /** Nothing is typed into the boxes now. */
  readonly isLocked: boolean
  /** The form is not that of this person any more: `form` has only what they typed. Not before an answer that is due. */
  readonly lock: WindowLock | null
  /** The window was emptied after a save, and nothing has been typed since. */
  readonly justSaved: boolean
  readonly unsettled: Unsettled | null
  readonly unfolded: ReadonlySet<number>
  readonly focus: FocusOn | null
  /** What is said to be wrong with a field now. */
  readonly problemOf: (key: string) => string | null
  /** What somebody else has made of it since the window was opened. */
  readonly markOf: (field: FormField) => Mark | null
  /** What waits for a yes there (decision 0034 §7), in words; null: nothing. */
  readonly waitsOf: (field: FormField) => string | null
  /** What is saved takes back what waits there. */
  readonly takesBack: (key: string) => boolean
  /** What an upload has left there and is no value (decision 0034 §4a); null: nothing. */
  readonly textOf: (field: FormField) => string | null
  /** Null: nobody is asked whether it may go. */
  readonly agree: (field: FormField) => (() => void) | null
  /** The records beside which those of the field are looked for; null: one of them is not chosen yet. */
  readonly besideOf: (field: FormField) => Readonly<Record<string, string>> | null
  /** Whom what is typed in the field in full means is asked now; false: nobody, or it is not known. */
  readonly meant: (field: FormField) => Promise<boolean>
  /** Others will see the record with what is to be saved: they are asked, and nothing is sent before; null: nothing is. */
  readonly sharing: { readonly onYes: () => void; readonly onNo: () => void } | null
  readonly isReversed: (from: string, to: string) => boolean
  readonly lacksOne: boolean
  readonly change: (key: string, entry: Entry) => void
  readonly leave: (key: string) => void
  readonly unfold: (index: number) => void
  readonly send: (then: 'close' | 'next') => Promise<void>
  readonly isDirty: boolean
}

/** As a place where something waits is called. */
const placeOf = ({ path, item, slot }: FormField): string => pathOf({ field: path, item, slot })
const without = <T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> =>
  new Map([...map].filter(([one]) => one !== key))

/** Folded, nobody would know that something stands in them. */
const filledIn = (form: FormDefinition, all: readonly (Stands | null)[]): readonly number[] =>
  form.sections.flatMap(({ fields }, index) => {
    const isFilled = all.some(
      (stands) =>
        stands !== null && fields.some((field) => !isEmptyValue(standsAt(stands.values, field))),
    )
    return isFilled ? [index] : []
  })

export interface RecordFormOptions {
  readonly locale: Locale
  readonly form: FormDefinition
  readonly save: SaveRecord
  /** Instead of `save`: the window is of a record that is there. */
  readonly changing: Changing | undefined
  /** What stands in the boxes of a new one to begin with: left as it is, nobody has typed anything. */
  readonly start?: Draft | undefined
  readonly lock: WindowLock | null
  readonly onClose: (mayBeSaved: boolean) => void
}

export function useRecordForm(options: RecordFormOptions): RecordForm {
  const { locale, form: given, save, changing, onClose } = options
  const [start] = useState(options.start ?? {})
  const [entered, setEntered] = useState<Entered>({ ...NOTHING, draft: start })
  const [pending, setPending] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [unsettled, setUnsettled] = useState<Unsettled | null>(null)
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(new Set())
  const [focus, setFocus] = useState<FocusOn | null>(null)
  const names = useContext(NamesIn)
  const [sharing, setSharing] = useState<readonly string[] | null>(null)
  /** Companies with which others may see the record: they have said so. */
  const shared = useRef(new Set<string>())
  const recordId = useRequestId()
  const requestId = useRequestId()
  const afterPress = useAfterPress()
  // Not the state: a second press can come before it is drawn.
  const running = useRef(false)
  const lock = pending ? null : options.lock
  const lockNow = useRef(options.lock)
  useLayoutEffect(() => {
    lockNow.current = options.lock
  })
  /** Asked anew after an answer: it may have come meanwhile. */
  const isLockedNow = (): boolean => lockNow.current !== null
  const { draft: typed, left, tried, refused } = entered
  const { record = null, was = null, stage, held = null } = changing?.seen ?? {}
  const isLocked = changing !== undefined && (stage !== 'open' || held !== null)
  const form = useMemo(
    () => (record === null ? given : formOver(given, record, new Set(Object.keys(typed)), locale)),
    [given, record, typed, locale],
  )
  const stands = useMemo(
    () => (record === null ? null : standsIn(given, record, locale)),
    [given, record, locale],
  )
  const stood = useMemo(
    () => (was === null ? null : standsIn(given, was, locale)),
    [given, was, locale],
  )
  const draft = useMemo(() => ({ ...stands?.entries, ...typed }), [stands, typed])
  const { waits } = changing?.seen ?? {}
  /** What stands there was typed again where something waits for a yes: that is taken back. */
  const againIn = useCallback(
    (own: FormDefinition, there: Stands | null): ReadonlySet<string> =>
      new Set(
        fieldsOf(own).flatMap((field) => {
          const key = keyOf(field)
          const isAsked = (waits?.get(placeOf(field)) ?? []).length > 0
          const isThere = there !== null && isSameEntry(typed[key], there.entries[key])
          return isAsked && key in typed && isThere ? [key] : []
        }),
      ),
    [waits, typed],
  )
  const again = useMemo(() => againIn(form, stands), [againIn, form, stands])
  const read = useMemo(
    () => readDraft(form, draft, locale, stands, again),
    [form, draft, locale, stands, again],
  )
  const isChanged = changing === undefined ? isDirty(typed, start) : read.changed.size > 0
  const drawn = useMemo(() => {
    if (lock === null) return form
    // Over a record only what is another value: what was typed and put back is as it was.
    const isTyped = ([key, entry]: [string, Entry]): boolean =>
      record === null ? !isEmptyEntry(entry) : read.changed.has(key)
    const own = Object.fromEntries(Object.entries(typed).filter(isTyped))
    return lockedForm(given, own, { locale, hasEmptied: record !== null })
  }, [lock, form, given, typed, record, read, locale])
  const shown = useMemo(
    () => new Set([...unfolded, ...filledIn(form, [stands, stood])]),
    [unfolded, form, stands, stood],
  )
  /** The same over the record as it is when its turn comes. */
  const changesIn: ChangesIn = (now) => {
    const there = standsIn(given, now, locale)
    const own = formOver(given, now, new Set(Object.keys(typed)), locale)
    const fields = new Map(fieldsOf(own).map((field) => [keyOf(field), field]))
    const entries = { ...there.entries, ...typed }
    const { changes } = readDraft(own, entries, locale, there, againIn(own, there))
    return changes.map((one) => {
      const { field: path, item, slot, link, many } = one.spot
      const key = keyOf({ path, item, slot })
      const field = fields.get(key)
      if (field === undefined) return one
      const text = shownValue(field, one.value, locale)
      if (link !== true || many !== true || slot !== undefined) return { ...one, text }
      // What somebody else has linked there since stays.
      const [before, stand] = [was ?? now, now].map(({ values }) => linksAt(values, one.spot))
      const edit = ownLinkEdit(one.value, before ?? [], stand ?? [])
      const drops = entered.agreed.get(key)
      return { ...one, text, edit: { ...edit, ...(drops === undefined ? {} : { drops }) } }
    })
  }
  const run = changing?.run
  const isUnread = read.changes.length < read.changed.size
  useEffect(() => {
    run?.typed(isChanged, isUnread ? null : changesIn)
  })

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
    /** Of the places of a link the server says which of those that were sent. */
    const keyAt = ({ path, item, index = 0 }: RecordFieldError): string => {
      const own = keyOf({ path, item })
      if (known.has(own)) return own
      const places = fieldsOf(form).filter(
        (field) =>
          field.path === path && (field.slot === undefined || read.changed.has(keyOf(field))),
      )
      const place = places[places.length > 1 ? index : 0]
      return place === undefined ? own : keyOf(place)
    }
    const here = fields
      .map((field) => [keyAt(field), field.code] as const)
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

  const besideOf = (field: FormField): Readonly<Record<string, string>> | null => {
    const all = fieldsOf(form)
    const found = (field.column?.write?.within ?? []).map((path) => {
      const own = all.find((one) => one.path === path && one.column !== undefined)
      if (own === undefined)
        return [path, linksAt(record?.values ?? {}, { field: path })[0]?.id] as const
      const { ids, typed: open } = namesIn(draft[keyOf(own)])
      return [path, open === '' ? ids[0] : null] as const
    })
    if (found.some(([, id]) => id === null)) return null
    return Object.fromEntries(found.flatMap(([path, id]) => (id == null ? [] : [[path, id]])))
  }
  const typedIn = (field: FormField): string =>
    field.column !== undefined && isNamed(field.column) ? namesIn(draft[keyOf(field)]).typed : ''

  /** Whom what is typed there means is asked of the server, as the table asks it. */
  const meant = async (field: FormField): Promise<boolean> => {
    const { column } = field
    const [key, text, beside] = [keyOf(field), typedIn(field), besideOf(field)]
    if (names === null || column === undefined || text === '' || beside === null) return false
    const answer = await names
      .whom(column, text, { beside, names: field.names })
      .catch(() => ({ code: 'lookup_unread' }) as const)
    return new Promise((resolve) => {
      afterPress(() => {
        // Something else is typed by now, there or beside it: nothing was said of that.
        const { current: now } = latest
        const isSame =
          now.typedIn(field) === text &&
          JSON.stringify(now.besideOf(field)) === JSON.stringify(beside)
        if (isSame)
          flushSync(() => {
            setEntered((last) => {
              if ('code' in answer)
                return { ...last, refused: new Map([...last.refused, [key, answer.code]]) }
              const before = column.write?.many === true ? namesIn(last.draft[key]).ids : []
              const entry = entryOfNames([...new Set([...before, ...answer.ids])])
              return {
                ...last,
                draft: { ...last.draft, [key]: entry },
                refused: without(last.refused, key),
              }
            })
          })
        resolve(isSame && 'ids' in answer)
      })
    })
  }
  /** One may be looked for beside another: in turns, until nothing more can be asked. */
  const allMeant = async (): Promise<void> => {
    const asked = new Set<string>()
    for (;;) {
      const { current: now } = latest
      const next = now.fields.filter(
        (field) =>
          !asked.has(keyOf(field)) && now.typedIn(field) !== '' && now.besideOf(field) !== null,
      )
      if (next.length === 0) return
      for (const field of next) asked.add(keyOf(field))
      await Promise.all(next.map((field) => latest.current.meant(field)))
    }
  }

  /** The companies that are to be written, and of which it was not said yet that others may see the record. */
  const newCompanies = (): readonly (readonly [FormField, readonly string[]])[] =>
    fieldsOf(form).flatMap((field) => {
      const key = keyOf(field)
      if (field.column?.write?.shares !== true || !read.changed.has(key)) return []
      const there = new Set(namesIn(stands?.entries[key]).ids)
      const ids = namesIn(draft[key]).ids.filter((id) => !there.has(id) && !shared.current.has(id))
      return ids.length === 0 ? [] : [[field, ids]]
    })
  /** False: nothing is sent now. */
  const maySee = async (): Promise<boolean> => {
    for (const [field, ids] of newCompanies()) {
      const answer = names?.isShared(field.column as GridColumn, ids)
      const isShared = (await answer?.catch(() => null)) ?? null
      if (isShared === false) continue
      if (isShared === null) refuse('not_saved', [{ path: field.path, code: 'lookup_unread' }])
      else setSharing(ids)
      return false
    }
    return true
  }

  const send = async (then: 'close' | 'next'): Promise<void> => {
    // A second press, or a key held down: the one before it was saved, and there is nothing new yet.
    if (running.current || justSaved || isLockedNow()) return
    if (changing !== undefined) {
      if (!changing.run.take() || isLocked) return
      if (fieldsOf(form).some((field) => typedIn(field) !== '')) {
        running.current = true
        setPending(true)
        await allMeant()
        running.current = false
        flushSync(() => {
          setPending(false)
        })
        // The page was left: nothing goes from it any more.
        if (!isHere.current) return
      }
      await latest.current.go(then)
      return
    }
    await go(then)
  }
  /** What stands in the boxes by now. */
  const go = async (then: 'close' | 'next'): Promise<void> => {
    if (running.current || isLockedNow()) return
    if (changing !== undefined) {
      if (isLocked) return
      // Nothing is another value: there is nothing to send.
      if (!isChanged && !changing.seen.isUnsettled) {
        onClose(false)
        return
      }
    }
    if (!isReady(read)) {
      setEntered((last) => ({ ...last, tried: true, failure: null }))
      showProblems(read.problems.keys(), read.saysNothing ? sectionOfOne(form) : -1)
      return
    }
    running.current = true
    setPending(true)
    setEntered((last) => ({ ...last, refused: new Map(), failure: null }))
    const isAsked = changing !== undefined && newCompanies().length > 0
    if (isAsked && (!(await maySee()) || !isHere.current)) {
      running.current = false
      setPending(false)
      return
    }
    const { values } = read
    const sent =
      changing === undefined
        ? save({
            requestId: requestId.current(JSON.stringify(values)),
            ...{ id: recordId.current(), values },
          })
        : changing.run.save(changesIn)
    const result = await sent.catch((): SaveResult => ({ ok: false, code: 'unknown_error' }))
    if (!result.ok) {
      running.current = false
      setPending(false)
      refuse(result.code, result.fields)
      return
    }
    requestId.renew()
    recordId.renew()
    // Still running: until the page has taken the window away, nothing more is sent from it. Nor is there a next one
    // in a form that is not theirs any more.
    if (then === 'close' || isLockedNow()) {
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

  const latest = useRef({ fields: fieldsOf(form), typedIn, besideOf, meant, go })
  useLayoutEffect(() => {
    latest.current = { fields: fieldsOf(form), typedIn, besideOf, meant, go }
  })
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])

  return {
    ...{ form: drawn, entered, draft, stands, read, pending, justSaved, unsettled, lock },
    ...{ unfolded: shown, focus, send },
    isLocked: pending || isLocked || lock !== null,
    isDirty: isChanged,
    markOf: (field) => {
      if (stands === null || stood === null || lock !== null) return null
      return markOf(field, { was: stood, stands, entry: draft[keyOf(field)] }, locale)
    },
    waitsOf: (field) => {
      const waits = changing?.seen.waits.get(placeOf(field)) ?? []
      if (waits.length === 0 || stands === null || lock !== null) return null
      const now = standsAt(stands.values, field)
      const texts = waits.map((one) => {
        const value = shownValue(field, one.value, locale)
        return formText(locale, isOutrun(one, now) ? 'waits_outrun' : 'waits', { value })
      })
      return [...new Set(texts)].join('. ')
    },
    problemOf: (key) =>
      lock !== null
        ? null
        : (refused.get(key) ?? (tried || left.has(key) ? (read.problems.get(key) ?? null) : null)),
    takesBack: (key) => again.has(key) && lock === null,
    textOf: (field) =>
      field.column === undefined || lock !== null
        ? null
        : (record?.texts?.[field.column.path] ?? null),
    agree: (field) => {
      const key = keyOf(field)
      const left = field.column && record?.texts?.[field.column.path]
      if (left === undefined || refused.get(key) !== 'text_left') return null
      return () => {
        setEntered((last) => ({
          ...last,
          agreed: new Map([...last.agreed, [key, left]]),
          refused: without(last.refused, key),
        }))
      }
    },
    ...{ besideOf, meant },
    sharing:
      sharing === null
        ? null
        : {
            onNo: () => {
              setSharing(null)
            },
            onYes: () => {
              for (const id of sharing) shared.current.add(id)
              setSharing(null)
              void go('close')
            },
          },
    isReversed: (from, to) =>
      read.reversed.has(from) && (tried || (left.has(from) && left.has(to))),
    lacksOne: tried && read.saysNothing && lock === null,
    change: (key, entry) => {
      // What is on its way is what stands here.
      if (running.current || isLocked || lock !== null) return
      setJustSaved(false)
      // As it stands in the record: nothing is typed there any more. Not while what was sent may still change that.
      const isBack =
        stands !== null &&
        changing?.seen.isUnsettled !== true &&
        isSameEntry(entry, stands.entries[key]) &&
        // Said again where something waits, it is a word of its own.
        !fieldsOf(form).some(
          (one) => keyOf(one) === key && (waits?.get(placeOf(one)) ?? []).length > 0,
        )
      setEntered((last) => ({
        ...last,
        draft: isBack
          ? Object.fromEntries(Object.entries(last.draft).filter(([one]) => one !== key))
          : { ...last.draft, [key]: entry },
        refused: without(last.refused, key),
      }))
    },
    leave: (key) => {
      const isLeft = (): void => {
        setEntered((last) =>
          last.left.has(key) ? last : { ...last, left: new Set([...last.left, key]) },
        )
      }
      const field = fieldsOf(form).find((one) => keyOf(one) === key)
      // What is typed there is wrong only once nobody was meant by it.
      if (field !== undefined && typedIn(field) !== '') void meant(field).then(isLeft)
      else afterPress(isLeft)
    },
    unfold: (index) => {
      setUnfolded((open) => new Set([...open, index]))
      setFocus({ at: 'section', index })
    },
  }
}
