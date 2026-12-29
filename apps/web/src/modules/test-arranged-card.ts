import { act } from 'react'
import { named } from '../test/fixtures.ts'
import { click, fail, ok, type FakeApi, type Handler } from '../test/harness.tsx'
import { card, dataOf, later, opened, openCard, press, type Json } from './test-card-writes.ts'
import { typeInto } from '../grid/write/test-table.tsx'
import { cardOf, liftId, recordOf, ROWS, under, VIEW, type LiftServer } from './test-lifts.ts'

// The card of the first lift, with a server that keeps what is written in it and shows of a record what it is asked for:
// for what becomes of that when the card is arranged anew (decision 0032, 7c). Somebody else does that, unless a test says.

const LIFT = liftId(0)
export const RECORD = recordOf('lift', LIFT)
export const UPDATE = `POST ${under}/records/lift/${LIFT}/update`
export const HISTORY = `${RECORD}/history`
export const REVERT = `POST ${under}/operations/op-1/revert`
const OPTIONS = `POST ${under}/records/lift/options`

const LABELS: Readonly<Record<string, string>> = {
  ...{ note: 'Not', secret: 'Sır', plan: 'Plan', tower: 'Kule', shaft: 'Kuyu', load: 'Yük' },
}
type Path = 'note' | 'secret' | 'plan' | 'tower' | 'shaft' | 'load'
/** `plan`, `tower` and `shaft` name records; which shafts there are hangs on the tower. */
const writeOf = (path: string): Json => ({
  ...{ field: path, required: false },
  ...(['plan', 'tower', 'shaft'].includes(path) ? { link: true } : {}),
  ...(path === 'shaft' ? { within: ['tower'] } : {}),
})
const fieldOf = (path: string): Json => ({
  ...{ path, label: named(LABELS[path] ?? path), write: writeOf(path) },
  type: path === 'load' ? 'number' : writeOf(path)['link'] === true ? 'link' : 'text',
})

export interface Box {
  readonly id: string
  readonly label?: string
  readonly fields: readonly Path[]
}
export interface Tab {
  readonly id: string
  readonly label?: string
  readonly boxes: readonly Box[]
}
export const GENERAL = (...fields: readonly Path[]): Tab => ({
  id: 'general',
  boxes: [{ id: 'rest', label: 'Öteki bilgiler', fields }],
})
const HISTORY_TAB = {
  ...{ id: 'history', label: null },
  boxes: [{ kind: 'history', id: 'history', label: null }],
}

export class ArrangedCard {
  readonly #server: LiftServer
  readonly #inTable: readonly Path[]
  #tabs: readonly Tab[]
  #changes = 1
  values: Json = { note: 'not 0', secret: 'gizli 0', plan: null, tower: null, shaft: null }
  version = 1
  /** Of the numbers that are looked up there are these. */
  readonly numbers = new Set<string>()
  readonly sent: { readonly changes: Json; readonly columns: readonly string[] }[] = []

  constructor(server: LiftServer, tabs: readonly Tab[], inTable: readonly Path[] = ['note']) {
    this.#server = server
    this.#tabs = tabs
    this.#inTable = inTable
  }

  /** The card is another one for everybody from now on; this page hears of it when it asks for something. */
  arrange(...tabs: readonly Tab[]): void {
    this.#tabs = tabs
    this.#changes += 1
    this.#server.stamp = `arranged ${String(this.#changes)}`
  }
  byOther(values: Json): void {
    this.values = { ...this.values, ...values }
    this.version += 1
  }
  /** As an answer has it: with the columns that it was asked for. */
  record(columns?: readonly string[]): Json {
    const shown = Object.entries(this.values).filter(([path]) => columns?.includes(path) ?? true)
    const can = { delete: true, assign: true, writable: Object.keys(LABELS) }
    return {
      ...{ id: LIFT, version: this.version, key: 'A0', closed: [], can },
      values: Object.fromEntries(shown),
    }
  }
  #said(data: Json): Response {
    return ok({ ...data, stamp: this.#server.stamp })(undefined) as Response
  }

  readonly update: Handler = (body) => {
    const { changes, columns, version } = body as {
      readonly changes: Json
      readonly columns: string[]
      readonly version: number
    }
    if (version !== this.version)
      return fail(409, 'version_conflict', { record: this.record(columns) })(body)
    this.sent.push({ changes, columns })
    const next = Object.entries(changes).map(([path, value]) => {
      const id = (value as { readonly id?: string } | null)?.id
      if (id === undefined) return [path, value]
      return [path, { items: [{ link: `l ${id}`, id, key: id, label: id }], hasHidden: false }]
    })
    this.byOther(Object.fromEntries(next) as Json)
    return this.#said({
      operationId: `op-${String(this.sent.length)}`,
      ...{ warnings: [], record: this.record(columns) },
    })
  }

  routes(): Record<string, Handler> {
    const from = this.#server.routes
    return {
      [cardOf('lift')]: async (body) => {
        const data = await dataOf(from[cardOf('lift')], body)
        const tabs = this.#tabs.map(({ id, label, boxes }) => ({
          ...{ id, label: label === undefined ? null : named(label) },
          boxes: boxes.map((box) => ({
            ...{ kind: 'facts', id: box.id, fields: box.fields.map(fieldOf) },
            label: box.label === undefined ? null : named(box.label),
          })),
        }))
        return this.#said({ ...data, design: true, tabs: [...tabs, HISTORY_TAB] })
      },
      [VIEW]: async (body) => {
        const data = await dataOf(from[VIEW], body)
        const [number] = data['columns'] as Json[]
        const more = this.#inTable.map((path) => ({
          ...fieldOf(path),
          name: named(LABELS[path] ?? path),
        }))
        return this.#said({ ...data, columns: [number, ...more] })
      },
      [ROWS]: async (body) => {
        const { rows, ...data } = await dataOf(from[ROWS], body)
        const [first = {}, ...others] = rows as Json[]
        const { values, version } = this.record(this.#inTable)
        const own = { ...(first['values'] as Json), ...(values as Json) }
        const writableSets = [[...this.#inTable]]
        return this.#said({
          ...{ ...data, writableSets, rows: [{ ...first, version, values: own }, ...others] },
        })
      },
      [RECORD]: () => this.#said({ ...this.record(), unmet: [] }),
      [UPDATE]: (body) => this.update(body),
      [OPTIONS]: (body) => {
        const { resolve = [] } = body as { readonly resolve?: readonly { text: string }[] }
        if (resolve.length === 0) return this.#said({ options: [], hasMore: false })
        return this.#said({
          resolved: resolve.map(({ text }) =>
            this.numbers.has(text) ? { id: text } : { missing: true },
          ),
        })
      },
      [HISTORY]: () =>
        this.#said({
          operations: [
            {
              ...{ operationId: 'op-h', kind: 'edit', at: '2026-12-25T11:32:00.000Z' },
              actor: { id: 'someone', name: 'Ada Örnek' },
              changes: [
                { path: 'secret', old: 'eskisi', new: this.values['secret'], byEngine: false },
              ],
            },
          ],
          fields: [{ path: 'secret', name: named('Sır'), type: 'text' }],
          ...{ lists: {}, next: null },
        }),
    }
  }
  open(more: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> {
    return openCard(this.#server, { ...this.routes(), ...more })
  }
}

/** This page hears that something is another one by now, and has read all of it again. */
export async function heard(): Promise<void> {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  for (let i = 0; i < 3; i += 1) await later()
}
export const write = async (path: string, text: string): Promise<void> => {
  await opened(path)
  typeInto(text)
  await press('Enter')
}
const nameOf = (one: Element): string => one.getAttribute('aria-label') ?? one.textContent
export const buttonIn = (label: string, within: ParentNode = card()): HTMLButtonElement => {
  const all = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = all.find((one) => nameOf(one) === label)
  if (found === undefined) throw new Error(`no ${label} among ${all.map(nameOf).join('; ')}`)
  return found
}
export const hasIn = (label: string, within: ParentNode = card()): boolean =>
  [...within.querySelectorAll('button')].some((one) => nameOf(one) === label)
/** What was not saved, as it stands in the list under the table. */
export const listed = async (): Promise<HTMLElement> => {
  const list = (): HTMLElement | null => document.querySelector('.problem-list')
  if (list() === null)
    await click(document.querySelector('.grid-status .write-problems') as HTMLElement)
  const found = list()
  if (found === null) throw new Error('there is no list')
  return found
}
/** Nothing is said to be not saved. */
export const isAllSaved = (): boolean => document.querySelector('.write-problems') === null
export const tabNow = (): string =>
  card().querySelector('[role="tab"][aria-selected="true"]')?.textContent ?? ''
export const toTab = async (name: string): Promise<void> => {
  const tabs = [...card().querySelectorAll<HTMLElement>('[role="tab"]')]
  const found = tabs.find(({ textContent }) => textContent === name)
  if (found === undefined) throw new Error(`no tab ${name}`)
  await click(found)
  await later()
}
