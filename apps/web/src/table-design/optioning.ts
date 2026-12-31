import type { ApiError, ApiResult } from '../api/contract.ts'
import type { TableDesign } from '../api/views-client.ts'
import { askPatiently } from '../modules/patience.ts'
import { MOST_AGAIN } from './agreed-change.ts'
import { isClosing, type Desk } from './design-desk.ts'
import {
  fieldOf,
  type Change,
  type DesignRun,
  type DesignRunOptions,
  type DesignSeen,
  type Said,
} from './design-state.ts'
import {
  askedOf,
  carriedOptions,
  isNothing,
  newOnes,
  NO_CHANGE,
  wrongInOptions,
  type ListOption,
} from './options-draft.ts'

// Other options for the list a column takes its values from, before they are asked for (decision 0031, 6b-4): changed on
// a page of their own, which is opened from that of the column. Asking and saving is the way of every change
// (design-run.ts); the options are those of the page of the column, and a change says which definition that was read from.

export type Optioned = Extract<Change, { readonly is: 'options' }>

export type OptionSaid = Extract<Said, { readonly is: 'option' }>

export interface Optioning extends Pick<DesignRun, 'showOptions' | 'writeOptions'> {
  /** What is asked for, or what is wrong with it; null: they are not at the options. */
  readonly described: () => Optioned | OptionSaid | null
  /** Reads anew what the change is made to. Null: nobody waits for it any more. */
  readonly read: () => Promise<ApiResult<unknown> | null>
  /** What they want, of the options as they are by now; null: nothing is left of it, which is said. */
  readonly now: (change: Optioned) => Optioned | null
  /** Why the server has not taken it, put right on the page where that can be; null: only the code says it. */
  readonly refused: (error: ApiError) => Said | null
  /** What went while the options were read anew, once. */
  readonly lost: (isAgain: boolean) => Said | null
}

const SAME: OptionSaid = { is: 'option', rule: 'same', option: null }

/** `onGone`: nothing is chosen there any more. `toPage`: back to the options. */
export function createOptioning(
  desk: Desk,
  { column: ask, nameOf }: Pick<DesignRunOptions, 'column' | 'nameOf'>,
  onGone: () => void,
  toPage: (change: Optioned, part: Partial<DesignSeen>) => void,
): Optioning {
  const { seen, set, turnTo } = desk
  const named = ({ id, label }: ListOption): string => nameOf({ label, place: id })
  const changeNow = (): Optioned | null => {
    const { options, column } = seen()
    const field = column?.of.field ?? null
    if (options === null || field === null) return null
    return { is: 'options', field, ...askedOf(options.draft, options.items, named) }
  }

  return {
    showOptions: () => {
      const { stage, work, column } = seen()
      const items = column?.page?.options?.items
      if (stage !== 'column' || work !== null || column === null || items === undefined) return
      turnTo('options', {
        column: { ...column, name: column.given, isTouched: false },
        options: { draft: NO_CHANGE, items, lost: [] },
      })
    },
    writeOptions: (change) => {
      const { stage, work, options } = seen()
      if (stage !== 'options' || work !== null || options === null) return
      set({ options: { ...options, draft: change(options.draft) }, said: null })
    },
    described: () => {
      const { options, column } = seen()
      const [part, change] = [column?.page?.options, changeNow()]
      if (options === null || part === undefined || change === null) return null
      const wrong = wrongInOptions(options.draft, part)
      if (wrong !== null) return { is: 'option', ...wrong, limit: part.limit }
      return isNothing(change) ? SAME : change
    },
    read: async () => {
      for (let left = MOST_AGAIN; ; left -= 1) {
        const table: ApiResult<TableDesign> | null = await desk.read()
        const { column: at } = seen()
        const field = at === null ? null : fieldOf(at.of)
        if (table?.ok !== true || field === null) return table
        // Whoever asks for it hears that it is gone.
        if (!table.data.columns.some((one) => fieldOf(one) === field)) return table
        const { baseVersionId } = table.data
        const page = await askPatiently(() => ask({ baseVersionId, field }), desk.isOpen)
        if (page === null) return null
        if (page.ok) {
          const { column } = seen()
          if (column !== null)
            set({ column: { ...column, page: page.data, readWith: baseVersionId } })
          return page
        }
        if (page.error.code === 'person_changed') {
          desk.leave()
          return null
        }
        if (isClosing(page)) {
          desk.shut()
          return null
        }
        if (page.error.code !== 'definition_changed' || left === 0) return page
      }
    },
    now: (change) => {
      const { options, column } = seen()
      const items = column?.page?.options?.items
      if (options === null || items === undefined) {
        onGone()
        return null
      }
      if (items === options.items) return change
      const { draft, lost } = carriedOptions(options.draft, options.items, items, named)
      const next = { draft, items, lost: [...options.lost, ...lost] }
      set({ options: next })
      const wanted = changeNow()
      if (wanted !== null && !isNothing(wanted)) return wanted
      toPage(change, {
        options: { ...next, lost: [] },
        said:
          next.lost.length === 0 ? SAME : { is: 'option_lost', names: next.lost, isAgain: false },
      })
      return null
    },
    refused: ({ code, optionRefusal: why }) => {
      const { options, column } = seen()
      const page = column?.page
      if (options === null || column === null || page?.options === undefined) return null
      if (code === 'validation_failed') return { is: 'option', rule: 'refused', option: null }
      if (why?.is === 'full') return { is: 'option', rule: 'full', option: null, limit: why.limit }
      if (why?.is === 'taken') {
        const [part, at] = why.at.split('.')
        const option =
          part === 'names'
            ? changeNow()?.names[Number(at)]?.option
            : newOnes(options.draft)[Number(at)]?.id
        return { is: 'option_taken', option: option ?? null, isOpen: why.isOpen, like: why.like }
      }
      if (why?.is !== 'kept') return null
      // They are on again, and what keeps each is said under it.
      const kept = new Map(why.options.map((one) => [one.option, one.keptBy]))
      const items = page.options.items.map((item) => {
        const places = kept.get(item.id)
        return places === undefined
          ? item
          : {
              ...item,
              keptBy: places.map(({ labels, ...one }) => ({ ...one, labels: [...labels] })),
            }
      })
      const closed = options.draft.closed.filter((id) => !kept.has(id))
      set({
        column: { ...column, page: { ...page, options: { ...page.options, items } } },
        options: { ...options, items, draft: { ...options.draft, closed } },
      })
      return { is: 'option_kept', names: items.filter(({ id }) => kept.has(id)).map(named) }
    },
    lost: (isAgain) => {
      const { options } = seen()
      if (options === null || options.lost.length === 0) return null
      set({ options: { ...options, lost: [] } })
      return { is: 'option_lost', names: options.lost, isAgain }
    },
  }
}
