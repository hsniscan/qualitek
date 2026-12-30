import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult, ErrorCode, OptionRefusal } from '../api/contract.ts'
import type { ColumnOptions, ColumnPage } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { changeOf, isKept } from './design-state.ts'
import type { OptionsDraft } from './options-draft.ts'
import { DESIGN, no, OPTIONS, undoOf, yes } from './test-design.ts'
import { at, opened, PAGE, settle, world, type World } from './test-run.ts'

// Other options for the list of a column (decision 0031, 6b-4), without their looks. That they go the one way every
// change goes is asked in removal-run.test.ts.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const pageWith = (more: Partial<ColumnOptions> = {}): ApiResult<ColumnPage> =>
  yes({ ...PAGE, type: 'choice', options: { ...OPTIONS, ...more } })
const NEWER = { ...DESIGN, baseVersionId: 'version-9' }
const refusal = (code: ErrorCode, optionRefusal: OptionRefusal): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null, optionRefusal },
})

async function atOptions(part: Partial<OptionsDraft> = {}): Promise<World> {
  const one = world()
  one.pages.push(pageWith())
  await opened(one)
  one.run.show('load')
  await settle()
  one.run.name('Yarım kalan ad')
  one.run.showOptions()
  one.run.writeOptions((draft) => ({ ...draft, ...part }))
  return one
}
const next = async (one: World): Promise<void> => {
  one.run.next()
  await settle()
}

describe('the options of a column', () => {
  it('are asked for all at once, and saved under the same id', async () => {
    const one = await atOptions({
      ...{ names: { south: 'Liman' }, added: [{ id: 'box', name: 'Batı' }], opened: ['east'] },
    })
    // The name of the column was let go before.
    expect(one.run.seen().column?.name).toBe('Yük')
    expect(isKept(one.run.seen())).toBe(true)
    await next(one)
    one.run.agree()
    await settle()
    const [first, second] = one.optioned
    expect(first).toEqual({
      ...{ id: first?.id, baseVersionId: 'version-1', field: 'load', confirmed: false },
      ...{ names: [{ option: 'south', label: 'Liman' }], added: ['Batı'] },
      ...{ closed: [], opened: ['east'] },
    })
    expect(second).toEqual({ ...first, confirmed: true })
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'options_changed', label: named('Yük') })
    expect(isKept(one.run.seen())).toBe(false)
  })

  it('go nowhere while nothing was changed, or none would stay on', async () => {
    const one = await atOptions()
    await next(one)
    expect(at(one).said).toMatchObject({ is: 'option', rule: 'same' })
    one.run.writeOptions((draft) => ({ ...draft, closed: ['north', 'south'] }))
    await next(one)
    expect(at(one).said).toMatchObject({ is: 'option', rule: 'last' })
    expect(one.optioned).toEqual([])
  })

  it('say beside its row which name is taken', async () => {
    const added = [
      { id: 'empty', name: '' },
      { id: 'box', name: 'Doğu' },
    ]
    const one = await atOptions({ added })
    const why = { is: 'taken', at: 'added.0', isOpen: false, like: named('Doğu') } as const
    one.optionings.push(refusal('option_name_taken', why))
    await next(one)
    expect(at(one)).toMatchObject({ stage: 'options', work: null })
    expect(at(one).said).toMatchObject({ is: 'option_taken', option: 'box', isOpen: false })
  })

  it('stay on where something has begun to use them, and keep the rest of the draft', async () => {
    const one = await atOptions({ closed: ['south'], names: { north: 'Dağ' } })
    await next(one)
    const keptBy = [{ kind: 'rule_rows', labels: [named('Bakım kuralları')], rows: 1 }] as const
    const why = { is: 'kept', options: [{ option: 'south', keptBy }] } as const
    one.optionings.push(refusal('option_not_closable', why))
    one.run.agree()
    await settle()
    const { stage, said, options, column } = one.run.seen()
    expect(stage).toBe('options')
    expect(said).toEqual({ is: 'option_kept', names: ['Güney'] })
    expect(options?.draft).toMatchObject({ closed: [], names: { north: 'Dağ' } })
    expect(column?.page?.options?.items[1]?.keptBy).toEqual(keptBy)
  })

  it('are read anew when the definition is another one, and what is lost is said', async () => {
    const one = await atOptions({ names: { south: 'Liman' }, closed: ['north'] })
    one.optionings.push(no('definition_changed'))
    one.designs.push(yes(NEWER))
    one.pages.push(pageWith({ items: OPTIONS.items.filter(({ id }) => id !== 'south') }))
    await next(one)
    const last = { baseVersionId: 'version-9', names: [], closed: ['north'] }
    expect(one.optioned.at(-1)).toMatchObject(last)
    expect(at(one).stage).toBe('effect')
    expect(at(one).said).toMatchObject({ is: 'option_lost', names: ['Güney'] })
  })

  it('lead back to the page of the column', async () => {
    const one = await atOptions({ closed: ['south'] })
    await next(one)
    one.run.back()
    expect(one.run.seen().stage).toBe('options')
    expect(one.run.seen().options?.draft.closed).toEqual(['south'])
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'column', options: null })
  })

  it('are not taken back once one of them is used, and no column is offered for removal', async () => {
    for (const why of [{ isUsed: true }, { isKept: true }]) {
      const one = world()
      const undo = { ...undoOf('patch', false, 'Yük'), is: 'options' as const, ...why }
      const columns = DESIGN.columns.map((column) => ({ ...column, isCustom: true as const }))
      one.designs.push(yes({ ...DESIGN, columns, undo }))
      await opened(one)
      expect(changeOf(one.run.seen())).toMatchObject({ kind: 'options', remove: null })
      one.run.undo('patch')
      await settle()
      expect(one.reverted).toEqual([])
    }
  })
})
