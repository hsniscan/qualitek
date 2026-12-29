import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { named } from '../test/fixtures.ts'
import { click, fail, ok, setupDom, type FakeApi, type Handler } from '../test/harness.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  box,
  card,
  dataOf,
  later,
  openCard,
  other,
  press,
  updateOf,
  value,
  type Fields,
  type Json,
} from './test-card-writes.ts'
import { cardOf, liftId, liftServer, recordOf, under, type LiftServer } from './test-lifts.ts'

// A field with more links than a box takes, on the card of its record (decision 0032, "Parça T": Y11). Only what comes
// and what goes is sent, and never the whole.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
installDialogDouble()

const [READ, UPDATE] = [recordOf('lift', liftId(0)), updateOf('lift', liftId(0))]
const OPTIONS = `POST ${under}/records/lift/options`
const UNDO = `POST ${under}/operations/op-doors/revert`
const doorId = (n: number): string => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`
const doorName = (n: number): string => `K-${String(n).padStart(3, '0')}`

interface Doors {
  linked: number[]
  hasHidden: boolean
  version: number
  /** Answers no write before it is told to. */
  isHeld: boolean
  /** Nor whom a number means. */
  isAskHeld: boolean
  refuses: string | null
  isDown: boolean
}
let server: LiftServer
let doors: Doors
/** Writes that wait for their answer. */
let waiting: (() => void)[]
let asking: (() => void)[]
beforeEach(() => {
  waiting = []
  asking = []
  onScreen(WIDE)
  server = liftServer()
  doors = {
    ...{ hasHidden: true, version: 1, refuses: null, linked: upTo(25) },
    ...{ isHeld: false, isAskHeld: false, isDown: false },
  }
})
const upTo = (n: number): number[] => Array.from({ length: n }, (_, at) => at + 1)
const linked = (): object => ({
  items: doors.linked.map((n) => ({
    ...{ link: `link-${String(n)}`, id: doorId(n), key: doorName(n), label: doorName(n) },
  })),
  hasHidden: doors.hasHidden,
})
interface Sent {
  readonly add: readonly { readonly id: string }[]
  readonly remove: readonly string[]
}
const change = ({ add, remove }: Sent): void => {
  const numberIn = (id: string): number => Number(id.slice(-12).replace(/^link-/, ''))
  const gone = new Set(remove.map((id) => Number(id.replace('link-', ''))))
  doors.linked = [...doors.linked.filter((n) => !gone.has(n)), ...add.map(({ id }) => numberIn(id))]
  doors.version += 1
}
const record = async (body: unknown): Promise<Json> => {
  const data = await dataOf(server.routes[READ], body)
  return {
    ...{ ...data, version: doors.version },
    values: { ...(data['values'] as object), doors: linked() },
    can: { delete: true, assign: true, writable: ['note', 'doors'] },
  }
}
const routes = (): Record<string, Handler> => ({
  [cardOf('lift')]: other(server, cardOf('lift'), (data) => {
    const fields = (data as unknown as Fields).tabs[0]?.boxes[0]?.fields ?? []
    const [note = {}] = fields
    note['write'] = { field: 'note', required: false }
    fields.splice(1, fields.length - 1, {
      ...{ path: 'doors', label: named('Kapılar'), type: 'link', opens: 'door' },
      write: { field: 'doors', required: false, link: true, many: true },
    })
    return data
  }),
  [READ]: async (body) => ok(await record(body))(undefined),
  [OPTIONS]: async (body) => {
    if (doors.isAskHeld && (body as { readonly resolve?: unknown }).resolve !== undefined)
      await new Promise<void>((go) => {
        asking.push(go)
      })
    const { search = '', resolve } = body as {
      readonly search?: string
      readonly resolve?: readonly { readonly text: string }[]
    }
    if (resolve !== undefined)
      return ok({
        resolved: resolve.map(({ text }) => {
          // As with the real one the text need not be what the record is called.
          const n = upTo(60).find((one) => doorName(one) === text.toUpperCase().replace('K ', 'K-'))
          return n === undefined ? { missing: true } : { id: doorId(n) }
        }),
        stamp: server.stamp,
      })(undefined)
    const all = upTo(60).filter((n) => doorName(n).includes(search.toUpperCase()))
    return ok({
      options: all.slice(0, 20).map((n) => ({ id: doorId(n), label: doorName(n) })),
      ...{ hasMore: all.length > 20, stamp: server.stamp, person: 'x' },
    })(undefined)
  },
  [UPDATE]: async (body) => {
    if (doors.isHeld)
      await new Promise<void>((go) => {
        waiting.push(go)
      })
    const { changes, version } = body as { readonly changes: Json; readonly version: number }
    if (doors.isDown) return fail(500, 'internal_error')(body)
    if (doors.refuses !== null)
      return fail(400, 'validation_failed', {
        fields: [{ path: 'doors', code: doors.refuses }],
      })(body)
    if (version !== doors.version)
      return fail(409, 'version_conflict', { record: await record(body) })(body)
    change(changes['doors'] as Sent)
    return ok({
      ...{ operationId: 'op-doors', warnings: [], stamp: server.stamp },
      record: await record(undefined),
    })(undefined)
  },
})
const openDoors = (): Promise<FakeApi> => openCard(server, routes())
const sent = (api: FakeApi): readonly unknown[] =>
  api.calledWith(UPDATE).map(({ body }) => (body as { readonly changes: Json }).changes['doors'])

const popup = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('.cell-list')
  if (found === null) throw new Error('no list')
  return found
}
const lines = (list: 'found' | 'own'): readonly HTMLElement[] => [
  ...popup().querySelectorAll<HTMLElement>(`.link-${list} [role="option"]`),
]
const namesIn = (list: 'found' | 'own'): readonly (string | null | undefined)[] =>
  lines(list).map((one) => one.querySelector('b')?.textContent)
const line = (name: string): HTMLElement => {
  const found = [...lines('found'), ...lines('own')].find(
    (one) => one.querySelector('b')?.textContent === name,
  )
  if (found === undefined) throw new Error(`no line ${name}`)
  return found
}
const search = async (text: string): Promise<void> => {
  typeInto(text)
  await later()
  await later()
}
/** The write that has waited longest gets its answer. */
const letThrough = async (): Promise<void> => {
  waiting.shift()?.()
  await later()
  await later()
}
/** The numbers the server has linked by now. */
const numbers = (): readonly number[] => doors.linked.toSorted((a, b) => a - b)
const buttonIn = (within: ParentNode, text: string): HTMLElement => {
  const found = [...within.querySelectorAll('button')].find((one) => one.textContent.includes(text))
  if (found === undefined) throw new Error(`no button ${text}`)
  return found
}
/** The card is closed, and opened again with what stands there by now. */
const readAgain = async (): Promise<void> => {
  await click(card().querySelector('[aria-label="Kartı kapat"]') as HTMLElement)
  await later()
  await click(document.querySelector('.grid-status .write-problems') as HTMLElement)
  await click(buttonIn(document.querySelector('.problem-list') as HTMLElement, 'Kartta göster'))
  await later()
  await later()
}
const openList = async (): Promise<void> => {
  await click(value('doors') as HTMLElement)
  await later()
  // A sheet takes no press for a moment after it was drawn (use-quiet.ts).
  while (document.querySelector('dialog.edit-sheet [aria-disabled="true"]') !== null) await later()
}

describe('a value with several links, as few as a box takes', () => {
  it('begins behind them, so that typing takes none of them away (165)', async () => {
    doors.linked = upTo(3)
    await openDoors()
    await click(value('doors') as HTMLElement)
    const { value: text, selectionStart, selectionEnd } = box()
    expect(text).toBe('K-001; K-002; K-003')
    expect([selectionStart, selectionEnd]).toEqual([text.length, text.length])
  })
})

describe('a field with 25 links on the card (Y11)', () => {
  it('its pencil opens a list with each of them, and tells of those that are not seen without a number', async () => {
    await openDoors()
    await openList()
    expect(lines('own')).toHaveLength(25)
    expect(line('K-007').textContent).toBe('K-007Çıkar')
    expect(popup().textContent).toContain('Size açık olmayan bağlar var.')
    expect(box().value).toBe('')
    expect(document.activeElement).toBe(box())
    expect(card().textContent).not.toContain('henüz değiştirilemiyor')
  })

  it('sends only what was added and what was taken out, and never the whole', async () => {
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    expect(line('K-007').className).toContain('is-out')
    expect(line('K-007').getAttribute('aria-selected')).toBe('false')
    await search('k-03')
    expect(namesIn('found')).toEqual(
      upTo(9)
        .concat(0)
        .map((n) => doorName(30 + (n % 10)))
        .toSorted(),
    )
    await click(line('K-031'))
    expect(popup().querySelector('[role="status"]')?.textContent).toBe(
      'Eklenecek: 1. Çıkarılacak: 1.',
    )
    expect(asked(api, UPDATE)).toBe(0)
    await press('Enter')
    expect(sent(api)).toEqual([{ add: [{ id: doorId(31) }], remove: ['link-7'] }])
    expect(doors.linked).toEqual([...upTo(25).filter((n) => n !== 7), 31])
    expect(document.activeElement).toBe(value('doors'))
    expect(card().textContent).toContain('K-031')
    expect(card().textContent).not.toContain('K-007')
  })

  it('with the keys: the arrows go through both lists, Space adds or takes out, a second one takes it back', async () => {
    const api = await openDoors()
    await openList()
    await press('ArrowDown')
    await press('ArrowDown')
    expect(box().getAttribute('aria-activedescendant')).toBe(line('K-002').id)
    await press(' ')
    await press('ArrowDown')
    await press(' ')
    await press(' ')
    await search('K-040')
    await press('ArrowDown')
    await press(' ')
    await press('Enter')
    expect(sent(api)).toEqual([{ add: [{ id: doorId(40) }], remove: ['link-2'] }])
  })

  it('a number typed in full is added, also when nobody has chosen it from the list; one that is there is not', async () => {
    const api = await openDoors()
    await openList()
    await search('k-044')
    await press('Enter')
    expect(sent(api)).toEqual([{ add: [{ id: doorId(44) }], remove: [] }])
    await openList()
    await search('K-003')
    await press('Enter')
    expect(asked(api, UPDATE)).toBe(1)
    expect(refusedText()).toBeUndefined()
    await openList()
    await search('K-999')
    await press('Enter')
    expect(asked(api, UPDATE)).toBe(1)
    expect(card().querySelector('.record-refused')?.textContent).toBe('+ K-999')
  })

  it('Escape drops all of it, and something else pressed writes it', async () => {
    const api = await openDoors()
    await openList()
    await click(line('K-001'))
    await press('Escape')
    expect(asked(api, UPDATE)).toBe(0)
    await openList()
    expect(line('K-001').className).not.toContain('is-out')
    await click(line('K-002'))
    act(() => {
      box().blur()
    })
    await later()
    expect(sent(api)).toEqual([{ add: [], remove: ['link-2'] }])
  })

  it('goes with the card to its record when that is closed with the list open', async () => {
    const api = await openDoors()
    await openList()
    await click(line('K-004'))
    await click(card().querySelector('[aria-label="Kartı kapat"]') as HTMLElement)
    await later()
    expect(sent(api)).toEqual([{ add: [], remove: ['link-4'] }])
  })

  it('is undone in one step', async () => {
    const api = await openCard(server, {
      ...routes(),
      [UNDO]: async () => {
        doors.linked = upTo(25)
        doors.version += 1
        const now = await record(undefined)
        const said = { operationId: 'op-u', reverted: 1, skipped: [], record: now }
        return ok({ ...said, stamp: server.stamp })(undefined)
      },
    })
    await openList()
    await click(line('K-007'))
    await search('K-031')
    await click(line('K-031'))
    await press('Enter')
    expect(card().textContent).toContain('K-031')
    await press('z', { ctrlKey: true })
    expect(asked(api, UNDO)).toBe(1)
    expect(asked(api, UPDATE)).toBe(1)
    expect(card().textContent).not.toContain('K-031')
    expect(card().textContent).toContain('K-007')
  })

  it('stands with all its links while it is on its way, and a second change goes on from there', async () => {
    doors.isHeld = true
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await search('K-031')
    await click(line('K-031'))
    await press('Enter')
    expect(asked(api, UPDATE)).toBe(1)
    await openList()
    expect(namesIn('own')).toContain('K-031')
    expect(namesIn('own')).not.toContain('K-007')
    expect(namesIn('own')).toHaveLength(25)
  })
})

describe('somebody else has changed the same list meanwhile', () => {
  it('is asked, and with mine written what they did stays', async () => {
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await search('K-031')
    await click(line('K-031'))
    // They have added one, and taken one out.
    doors.linked = [...upTo(25).filter((n) => n !== 3), 50]
    doors.version = 2
    await press('Enter')
    expect(doors.linked).toContain(7)
    const why = card().querySelector('[data-why="doors"]')
    expect(why?.textContent).toContain('bir başkası bu listeyi değiştirdi')
    const mine = [...(why?.querySelectorAll('button') ?? [])].find((one) =>
      one.textContent.includes('yazılsın'),
    )
    expect(mine?.textContent).toBe('+ K-031; − K-007 yazılsın')
    await click(mine as HTMLElement)
    await later()
    expect(sent(api).at(-1)).toEqual({ add: [{ id: doorId(31) }], remove: ['link-7'] })
    expect(doors.linked).toEqual([...upTo(25).filter((n) => n !== 3 && n !== 7), 50, 31])
  })

  it('what was refused stands in the list again when it is opened, and is corrected there', async () => {
    const api = await openDoors()
    doors.refuses = 'link_not_found'
    await openList()
    await click(line('K-007'))
    await search('K-031')
    await click(line('K-031'))
    await press('Enter')
    expect(card().querySelector('.record-refused')?.textContent).toBe('+ K-031; − K-007')
    expect(card().querySelector('[data-why="doors"]')?.textContent).toContain('25 kayıt')
    doors.refuses = null
    await openList()
    expect(line('K-007').className).toContain('is-out')
    await click(line('K-031'))
    await press('Enter')
    expect(sent(api).at(-1)).toEqual({ add: [], remove: ['link-7'] })
  })
})

describe('a change of the list stays one, however many are linked by then', () => {
  it('a refused one is opened as the list, though only twenty are left', async () => {
    doors.linked = upTo(21)
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await search('K-099')
    await press('Enter')
    expect(card().querySelector('.record-refused')?.textContent).toBe('+ K-099; − K-007')
    doors.linked = upTo(20)
    doors.version = 2
    await readAgain()
    await openList()
    expect(box().value).toBe('')
    expect(lines('own')).toHaveLength(21)
    expect(line('K-007').className).toContain('is-out')
    await click(line('K-099'))
    await search('K-009')
    await press('Enter')
    expect(sent(api)).toEqual([{ add: [], remove: ['link-7'] }])
    expect(numbers()).toEqual(upTo(20).filter((n) => n !== 7))
  })

  it('one that waits is opened as the list too, and what comes after it is added to it', async () => {
    doors.linked = upTo(21)
    doors.isHeld = true
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await press('Enter')
    await openList()
    await click(line('K-008'))
    await press('Enter')
    await letThrough()
    expect(asked(api, UPDATE)).toBe(2)
    await openList()
    expect(box().value).toBe('')
    expect(namesIn('own')).toHaveLength(19)
    await search('K-031')
    await press('Enter')
    await letThrough()
    await letThrough()
    expect(numbers()).toEqual([...upTo(21).filter((n) => n !== 7 && n !== 8), 31])
  })

  it('and with mine written what somebody else has added stays', async () => {
    doors.linked = upTo(21)
    doors.isHeld = true
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await press('Enter')
    await openList()
    await click(line('K-008'))
    await letThrough()
    doors.isHeld = false
    doors.linked = [...doors.linked, 50]
    doors.version += 1
    await press('Enter')
    const why = card().querySelector('[data-why="doors"]') as HTMLElement
    expect(why.textContent).toContain('bir başkası bu listeyi değiştirdi')
    await click(buttonIn(why, '− K-008 yazılsın'))
    await later()
    expect(sent(api).at(-1)).toEqual({ add: [], remove: ['link-8'] })
    expect(numbers()).toEqual([...upTo(21).filter((n) => n !== 7 && n !== 8), 50])
  })
})

describe('put right while the first change is on its way', () => {
  beforeEach(() => {
    doors.isHeld = true
  })
  it.each(['pressed', 'typed'] as const)('what was taken out is put back (%s)', async (how) => {
    const api = await openDoors()
    await openList()
    await click(line('K-007'))
    await press('Enter')
    await openList()
    await search('K-007')
    if (how === 'pressed') await click(line('K-007'))
    await press('Enter')
    await letThrough()
    await letThrough()
    expect(sent(api).at(-1)).toEqual({ add: [{ id: doorId(7) }], remove: [] })
    expect(numbers()).toEqual(upTo(25))
  })

  it('what was added is taken out', async () => {
    const api = await openDoors()
    await openList()
    await search('K-031')
    await click(line('K-031'))
    await press('Enter')
    await openList()
    await click(line('K-031'))
    await press('Enter')
    await letThrough()
    await letThrough()
    expect(sent(api).at(-1)).toEqual({ add: [], remove: ['link-31'] })
    expect(numbers()).toEqual(upTo(25))
  })
})

describe('two numbers nobody has looked up yet', () => {
  it('are two: with one taken out the other one stays', async () => {
    const answers: (() => void)[] = []
    const { [OPTIONS]: options, ...others } = routes()
    const api = await openCard(server, {
      ...others,
      [OPTIONS]: async (body) => {
        if ((body as { readonly resolve?: unknown }).resolve !== undefined)
          await new Promise<void>((go) => {
            answers.push(go)
          })
        return (options as Handler)(body)
      },
    })
    for (const name of ['K-044', 'K-045']) {
      await openList()
      await search(name)
      await press('Enter')
    }
    await openList()
    const own = (name: string): HTMLElement =>
      lines('own').find((one) => one.querySelector('b')?.textContent === name) as HTMLElement
    await click(own('K-044'))
    expect(own('K-044').className).toContain('is-out')
    expect(own('K-045').className).not.toContain('is-out')
    await press('Enter')
    for (let n = 0; n < 4; n += 1) {
      answers.splice(0).forEach((go) => {
        go()
      })
      await later()
    }
    expect(sent(api)).toEqual([{ add: [{ id: doorId(45) }], remove: [] }])
  })
})

const DESK = ['at a desk', WIDE, false] as const
const FINGER = ['with a finger', 375, true] as const
/** Enter, or the button of the sheet. */
const saveList = async (): Promise<void> => {
  const sheet = document.querySelector('dialog.edit-sheet')
  if (sheet === null) {
    await press('Enter')
    return
  }
  // Held for a moment after it was drawn.
  await later()
  await click(buttonIn(sheet, 'Kaydet'))
  await later()
}
const answerNumbers = async (): Promise<void> => {
  for (const go of asking.splice(0)) go()
  await later()
  await later()
}
const refusedText = (): string | null | undefined =>
  card().querySelector('.record-refused')?.textContent
const why = (): string => card().querySelector('[data-why="doors"]')?.textContent ?? ''

describe.each([DESK, FINGER])(
  'the change before is not saved while the list is open again, %s',
  (_name, width, isTouch) => {
    // It is one editor: with a finger each of them once.
    const touched = isTouch ? [true] : [false, true]
    beforeEach(() => {
      onScreen(width, isTouch)
    })

    it.each(touched)(
      'a wrong number: what was said with it stands in the list, and is asked again with the next one (touched before: %s)',
      async (isTouched) => {
        doors.isAskHeld = true
        const api = await openDoors()
        await openList()
        await click(line('K-007'))
        await search('K-031')
        await click(line('K-031'))
        await search('K-099')
        await saveList()
        await openList()
        if (isTouched) await click(line('K-008'))
        await answerNumbers()
        expect(why()).toContain('bu numarada kayıt yok')
        expect(line('K-007').className).toContain('is-out')
        expect(namesIn('own')).toEqual(expect.arrayContaining(['K-031', 'K-099']))
        if (!isTouched) await click(line('K-008'))
        expect(line('K-008').className).toContain('is-out')
        expect(popup().querySelector('[role="status"]')?.textContent).toBe(
          'Eklenecek: 2. Çıkarılacak: 2.',
        )
        await saveList()
        await answerNumbers()
        expect(sent(api)).toEqual([])
        expect(refusedText()).toBe('+ K-031; + K-099; − K-007; − K-008')
        expect(why()).toContain('bu numarada kayıt yok')
        doors.isAskHeld = false
        await openList()
        await click(line('K-099'))
        await saveList()
        expect(sent(api)).toEqual([{ add: [{ id: doorId(31) }], remove: ['link-7', 'link-8'] }])
      },
    )

    it('what they say the other way in the open list is what holds', async () => {
      doors.isAskHeld = true
      const api = await openDoors()
      await openList()
      await click(line('K-007'))
      await click(line('K-006'))
      await search('K-031')
      await click(line('K-031'))
      await search('K-099')
      await saveList()
      await openList()
      await click(line('K-031'))
      await click(line('K-099'))
      await search('K-007')
      await answerNumbers()
      await saveList()
      expect(sent(api)).toEqual([{ add: [], remove: ['link-6'] }])
      expect(refusedText()).toBeUndefined()
    })

    it.each(isTouch ? ['k 031'] : ['K-031', 'k 031'])(
      'one that is taken out while it is looked up stays out once it is found (typed %s)',
      async (typed) => {
        doors.isAskHeld = true
        doors.isHeld = true
        await openDoors()
        await openList()
        await search(typed)
        await saveList()
        await openList()
        await click(line(typed))
        await answerNumbers()
        await letThrough()
        expect(numbers()).toContain(31)
        expect(line('K-031').className).toContain('is-out')
        expect(popup().querySelector('[role="status"]')?.textContent).toBe(
          'Eklenecek: 0. Çıkarılacak: 1.',
        )
        await saveList()
        await letThrough()
        expect(numbers()).toEqual(upTo(25))
      },
    )

    it.each(touched)(
      'refused by the server: the next change says it too (touched before: %s)',
      async (isTouched) => {
        doors.isHeld = true
        const api = await openDoors()
        await openList()
        await click(line('K-007'))
        await search('K-031')
        await click(line('K-031'))
        await saveList()
        await openList()
        if (isTouched) await click(line('K-008'))
        doors.refuses = 'link_not_found'
        await letThrough()
        expect(line('K-007').className).toContain('is-out')
        if (!isTouched) await click(line('K-008'))
        doors.refuses = null
        doors.isHeld = false
        await saveList()
        expect(sent(api).at(-1)).toEqual({
          ...{ add: [{ id: doorId(31) }], remove: ['link-7', 'link-8'] },
        })
        expect(refusedText()).toBeUndefined()
      },
    )

    it.each(touched)(
      'changed by somebody else: the question is of both changes (touched before: %s)',
      async (isTouched) => {
        doors.isHeld = true
        await openDoors()
        await openList()
        await click(line('K-007'))
        await search('K-031')
        await click(line('K-031'))
        await saveList()
        await openList()
        if (isTouched) await click(line('K-008'))
        doors.linked = [...upTo(25).filter((n) => n !== 3), 50]
        doors.version += 1
        await letThrough()
        expect(line('K-007').className).toContain('is-out')
        expect(namesIn('own')).toContain('K-050')
        if (!isTouched) await click(line('K-008'))
        await saveList()
        expect(why()).toContain('bir başkası bu listeyi değiştirdi')
        doors.isHeld = false
        const mine = buttonIn(
          card().querySelector('[data-why="doors"]') as HTMLElement,
          '+ K-031; − K-007; − K-008 yazılsın',
        )
        await click(mine)
        await later()
        expect(numbers()).toEqual([...upTo(25).filter((n) => ![3, 7, 8].includes(n)), ...[31, 50]])
      },
    )

    it.each(touched.map((one) => [one, one]))(
      'given up after errors of the server: the next change says it too (touched before: %s, written all the same: %s)',
      async (isTouched, isWritten) => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        // With some that are not seen nobody can say who has written it: it would be asked.
        doors.hasHidden = !isWritten
        doors.isDown = true
        await openDoors()
        await openList()
        await click(line('K-007'))
        await search('K-031')
        await click(line('K-031'))
        await saveList()
        await openList()
        if (isTouched) await click(line('K-008'))
        for (let n = 0; n < 12 && why() === ''; n += 1) {
          await act(() => vi.advanceTimersByTimeAsync(20_000))
          await later()
        }
        vi.useRealTimers()
        expect(why()).not.toBe('')
        expect(line('K-007').className).toContain('is-out')
        expect(namesIn('own')).toContain('K-031')
        if (!isTouched) await click(line('K-008'))
        doors.isDown = false
        if (isWritten) change({ add: [{ id: doorId(31) }], remove: ['link-7'] })
        await saveList()
        expect(numbers()).toEqual([...upTo(25).filter((n) => ![7, 8].includes(n)), 31])
        expect(refusedText()).toBeUndefined()
      },
    )

    it('left without a word, or untouched, what was not saved stays where it is told', async () => {
      doors.isHeld = true
      doors.refuses = 'link_not_found'
      const api = await openDoors()
      await openList()
      await click(line('K-007'))
      await saveList()
      await openList()
      await click(line('K-008'))
      await letThrough()
      if (isTouch)
        await click(buttonIn(document.querySelector('dialog.edit-sheet') as HTMLElement, 'Vazgeç'))
      else await press('Escape')
      await later()
      expect(refusedText()).toBe('− K-007')
      await openList()
      await saveList()
      expect(refusedText()).toBe('− K-007')
      expect(asked(api, UPDATE)).toBe(1)
    })
  },
)

describe('a thousand links', () => {
  it('what is typed is looked for from the top of the list, wherever that was scrolled to', async () => {
    doors.linked = upTo(999)
    await openDoors()
    await openList()
    const list = popup().querySelector('.link-own') as HTMLElement
    act(() => {
      list.scrollTop = 500 * 36
      list.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await search('K')
    expect(namesIn('own')).toContain('K-001')
    expect((popup().querySelector('.link-own') as HTMLElement).scrollTop).toBe(0)
  })

  it('only those in sight are drawn, and one of them is found by its number', async () => {
    doors.linked = upTo(999)
    const api = await openDoors()
    await openList()
    expect(lines('own').length).toBeLessThan(60)
    expect(lines('own')[0]?.getAttribute('aria-setsize')).toBe('999')
    const list = popup().querySelector('.link-own') as HTMLElement
    act(() => {
      list.scrollTop = 500 * 36
      list.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    expect(namesIn('own')).toContain('K-501')
    expect(namesIn('own')).not.toContain('K-001')
    await search('K-812')
    expect(namesIn('own')).toEqual(['K-812'])
    await click(line('K-812'))
    await press('Enter')
    expect(sent(api)).toEqual([{ add: [], remove: ['link-812'] }])
    expect(doors.linked).toHaveLength(998)
  })
})

describe('with a finger', () => {
  it('is the same list in the sheet over the card', async () => {
    onScreen(375, true)
    const api = await openDoors()
    await openList()
    const sheet = document.querySelector('dialog.edit-sheet')
    expect(sheet?.querySelector('h2')?.textContent).toBe('A0 · Kapılar')
    // The buttons under the box are held for a moment.
    await later()
    await click(line('K-009'))
    const save = [...(sheet?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent === 'Kaydet',
    )
    await click(save as HTMLElement)
    await later()
    expect(sent(api)).toEqual([{ add: [], remove: ['link-9'] }])
    expect(document.activeElement).toBe(value('doors'))
  })
})
