// What may be marked on the records of a table or a card (decision 0034 §4a, §4c): the sentence of each rule, told
// only to whoever can see every field the rule asks.
import { describe, expect, it } from 'vitest'
import {
  cardOf,
  compileAccess,
  compileRecords,
  effectiveAccess,
  viewDefinition,
} from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { change, person, readRealDefinition } from './support.ts'

const real = readRealDefinition()
const MANAGER = 'project_manager'

function accessOf(definition: typeof real): {
  readonly access: Access
  readonly models: ReturnType<typeof compileRecords>
} {
  const access = effectiveAccess(compileAccess(definition), person([MANAGER]))
  return { access, models: compileRecords(definition) }
}
const tableOf = (definition: typeof real): ReturnType<typeof viewDefinition> => {
  const { access, models } = accessOf(definition)
  return viewDefinition(access, 'weld_log_grid', { models })
}

describe('the marks of a table', () => {
  it('tells the sentence of every rule, and that files are uploaded', () => {
    const view = tableOf(real)?.view
    expect(view?.texts).toBe(true)
    expect(view?.doubts).toMatchObject({
      $ahead: {},
      check_diameter: { tr: 'Çap 0 ile 60 inch arasında değil.' },
    })
  })

  it('says nothing of a rule that asks a field the person does not see', () => {
    const closed = change(real, {
      at: ['roles', MANAGER, 'hidden_fields'],
      set: { weld: ['fitup_date'] },
    })
    const view = tableOf(closed)?.view
    expect(view?.doubts).toHaveProperty('check_diameter')
    expect(view?.doubts).not.toHaveProperty('check_weld_date')
    const { access, models } = accessOf(closed)
    expect(cardOf(access, 'weld', { models })?.doubts).toEqual(view?.doubts)
  })

  it('is the same in an archived project, where nothing is written', () => {
    const { access, models } = accessOf(real)
    const offered = viewDefinition(access, 'weld_log_grid', { doubts: models.doubts })
    expect(offered?.view.doubts).toEqual(tableOf(real)?.view.doubts)
    expect(offered?.view.imports).toBeNull()
  })
})
