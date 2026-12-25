// Who may put the rules of a table to the records that stand (decision 0030 §5, N9), and who is told that it can be
// done. One missing right is enough for a no, and the no is the same whatever is missing.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { mayUndoFills, standingFills } from '../src/access/fill-rights.ts'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { BOLT_RULE, PUTTING, PUTTING_DEFINITION, RULE } from './records/filled-types.ts'
import { change, person, readRealDefinition } from './support.ts'

const compiled = compileAccess(PUTTING_DEFINITION)
const models = compileRecords(PUTTING_DEFINITION)
const as = (...roles: string[]): Access => effectiveAccess(compiled, person(roles))
const typesFor = (access: Access, table = 'norm', of = models): readonly string[] | null => {
  const fills = standingFills(access, of, table)
  return fills && [...fills.keys()]
}

describe('putting the rules to the records that stand', () => {
  it.each(Object.entries(PUTTING).map(([id, [, may]]) => [id, may] as const))(
    '%s: %s',
    (id, may) => {
      expect(typesFor(as(id))).toEqual(may ? ['seam', 'bolt'] : null)
      expect(mayUndoFills(as(id), models, 'norm')).toBe(may)
    },
  )

  it('is asked of the person: one role may keep the rules and another change the records', () => {
    expect(typesFor(as('keeps_rules', 'changes_all'))).toEqual(['seam', 'bolt'])
    expect(typesFor(as('keeps_rules'))).toBeNull()
    expect(typesFor(as('changes_all'))).toBeNull()
  })

  it('is not for somebody with a part of the records, though they see all and keep the rules', () => {
    // the records of others are only read, and a rule would write them
    expect(typesFor(as('keeps_rules', 'near_seams', 'reads_seams'))).toBeNull()
  })

  it('is not for somebody who sees a part of the rules, whatever they may change', () => {
    expect(as('near_rules').record('norm', 'create')).not.toBeNull()
    expect(typesFor(as('near_rules', 'changes_all'))).toBeNull()
  })

  it('takes a role: to own the account is to read, not to write', () => {
    const owner = { accountOwner: true, isMember: false, partyId: null }
    expect(typesFor(effectiveAccess(compiled, person([], owner)))).toBeNull()
  })

  it.each(['seam', 'no_such_table', 'constructor'])(
    'is nothing for %s, which has no rules',
    (table) => {
      expect(typesFor(as('chief'), table)).toBeNull()
    },
  )

  it('is only of rules that may be put to what stands', () => {
    const only = (...rules: object[]): readonly string[] | null => {
      const definition: JsonObject = change(PUTTING_DEFINITION, { at: ['rules'], set: rules })
      const access = effectiveAccess(compileAccess(definition), person(['chief']))
      return typesFor(access, 'norm', compileRecords(definition))
    }
    expect(only(RULE, { ...BOLT_RULE, bulk: false })).toEqual(['seam'])
    expect(only({ ...RULE, bulk: false }, { ...BOLT_RULE, bulk: false })).toBeNull()
  })

  it('is for the project manager and the quality engineer of the ready packages', () => {
    const real = readRealDefinition()
    const [realAccess, realModels] = [compileAccess(real), compileRecords(real)]
    const may = [...realAccess.roles.keys()].filter(
      (id) =>
        standingFills(effectiveAccess(realAccess, person([id])), realModels, 'ndt_rule') !== null,
    )
    expect(may.toSorted()).toEqual(['project_manager', 'qc_engineer'])
  })
})

describe('the page of the rules', () => {
  const real = readRealDefinition()
  const [realAccess, realModels] = [compileAccess(real), compileRecords(real)]
  const told = (role: string, view: string, isActive = true): boolean | undefined => {
    const access = effectiveAccess(realAccess, person([role]))
    const asked = isActive ? { models: realModels } : { applied: realModels.appliedTables }
    return viewDefinition(access, view, asked)?.view.fills
  }
  it('says that they can be put to the records, to whoever may, and nothing to anybody else', () => {
    const roles = [...realAccess.roles.keys()]
    expect(roles.filter((role) => told(role, 'ndt_rules_grid') !== undefined).toSorted()).toEqual([
      ...['project_manager', 'qc_engineer'],
    ])
    expect(told('qc_engineer', 'ndt_rules_grid')).toBe(true)
    expect(told('qc_engineer', 'weld_log_grid')).toBeUndefined()
    expect(told('qc_engineer', 'ndt_rules_grid', false)).toBeUndefined()
  })
})
