// Who may put the rules of a table to the records that stand (decision 0030 §5, N9), and who is told that it can be
// done. One missing right is enough for a no, and the no is the same whatever is missing.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { mayUndoRuled, ruledUndo, standingFills } from '../src/access/fill-rights.ts'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { BOLT_RULE, NORM, PUTTING, PUTTING_DEFINITION, RULE } from './records/filled-types.ts'
import { change, person, readRealDefinition, role } from './support.ts'

const ALL = ['read', 'create', 'update', 'delete']

const compiled = compileAccess(PUTTING_DEFINITION)
const models = compileRecords(PUTTING_DEFINITION)
const as = (...roles: string[]): Access => effectiveAccess(compiled, person(roles))
const typesFor = (access: Access, table = 'norm', of = models): readonly string[] | null => {
  const fills = standingFills(access, of, table)
  return fills && [...fills.keys()]
}

const mayUndo = (
  access: Access,
  type: string,
  paths: readonly string[],
  of: Parameters<typeof ruledUndo>[1] = models,
): boolean => mayUndoRuled(ruledUndo(access, of), type, paths)

describe('putting the rules to the records that stand', () => {
  it.each(Object.entries(PUTTING).map(([id, [, may]]) => [id, may] as const))(
    '%s: %s',
    (id, may) => {
      expect(typesFor(as(id))).toEqual(may ? ['seam', 'bolt'] : null)
      expect(mayUndo(as(id), 'seam', ['flat', 'flat_rule'])).toBe(may)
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

describe('undoing what only rules have written', () => {
  it('asks for the tables of all rules that write there', () => {
    const second = { ...RULE, id: 'second', lookup: { ...RULE.lookup, table: 'norm_b' } }
    const definition: JsonObject = change(
      PUTTING_DEFINITION,
      { at: ['record_types', 'norm_b'], set: NORM },
      {
        at: ['rules'],
        set: [
          { ...RULE, do: [RULE.do[0]] },
          { ...second, do: [RULE.do[1]] },
        ],
      },
      { at: ['roles', 'both'], set: role({ records: { norm: ALL, norm_b: ALL, seam: ALL } }) },
      { at: ['roles', 'one'], set: role({ records: { norm: ALL, seam: ALL } }) },
    )
    const [own, of] = [compileAccess(definition), compileRecords(definition)]
    const may = (id: string, ...paths: string[]): boolean =>
      mayUndo(effectiveAccess(own, person([id])), 'seam', paths, of)
    expect(of.fills.get('seam')?.map(({ table }) => table)).toEqual(['norm', 'norm_b'])
    expect(may('both', 'looks.share', 'flat')).toBe(true)
    expect(may('one', 'looks.share')).toBe(true)
    expect(may('one', 'flat')).toBe(false)
    expect(may('one', 'looks.share', 'flat')).toBe(false)
    // two tables may give the same field its values, each in other items of the group
    const [first] = of.fills.get('seam') ?? []
    if (first === undefined) throw new Error('no rule')
    const shared = { ...of, fills: new Map([['seam', [first, { ...first, table: 'norm_b' }]]]) }
    const mayShared = (id: string): boolean =>
      mayUndo(effectiveAccess(own, person([id])), 'seam', ['looks.share'], shared)
    expect([mayShared('both'), mayShared('one')]).toEqual([true, false])
  })

  describe('of a rule that has gone', () => {
    const gone: JsonObject = change(
      PUTTING_DEFINITION,
      { at: ['rules'], set: [] },
      {
        at: ['roles', 'opener'],
        set: role({ records: { seam: ALL }, hidden_fields: { seam: ['looks.share_rule'] } }),
      },
      { at: ['roles', 'near_opener'], set: role({ party_scope: 'own', records: { seam: ALL } }) },
      {
        at: ['record_types', 'seam', 'fields', 'flat', 'editable_by'],
        set: ['opener', 'near_opener'],
      },
    )
    const [own, of] = [compileAccess(gone), compileRecords(gone)]
    it.each([
      ['opener', ['flat', 'flat_rule'], true],
      // one of them is not seen
      ['opener', ['looks.share', 'looks.share_rule'], false],
      // the rate is not theirs to write
      ['chief', ['flat', 'flat_rule'], false],
      // theirs to write, and not on every record
      ['near_opener', ['flat', 'flat_rule'], false],
      ['reads_seams', ['flat_rule'], false],
      // nothing goes back of a field that has gone as well
      ['chief', ['was_here'], true],
      ['near_opener', ['was_here'], false],
    ] as const)('%s, %j: %s', (id, paths, may) => {
      expect(mayUndo(effectiveAccess(own, person([id])), 'seam', paths, of)).toBe(may)
    })
  })

  // the project manager puts the rules to the records and types no rate
  it('is left to those who type the rates of the ready packages when their rules have gone', () => {
    const real = change(readRealDefinition(), { at: ['rules'], set: [] })
    const [own, of] = [compileAccess(real), compileRecords(real)]
    const may = [...own.roles.keys()].filter((id) =>
      mayUndo(
        effectiveAccess(own, person([id])),
        'weld',
        ['ndt.group_rate', 'vt_rate', 'vt_rule'],
        of,
      ),
    )
    expect(may.toSorted()).toEqual(['qc_engineer', 'welding_engineer'])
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
