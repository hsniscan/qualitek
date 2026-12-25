// The stamp of what a person is shown (decision 0021 §3): every value of theirs that changes what they
// see changes it, one by one, and nothing else does.
import type { ProjectScope } from '@qualitek/db/query'
import { ANSWER_FORM, RUNS } from '@qualitek/engine'
import { describe, expect, it } from 'vitest'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import { readStamp, stampOf } from './view-stamp.ts'

const id = (last: string): string => `0190a000-0000-7000-8000-0000000000${last}`

const SCOPE: ProjectScope = {
  userId: id('01'),
  accountId: id('02'),
  projectId: id('03'),
  accountRole: null,
  isMember: true,
  roleKeys: ['alpha', 'beta'],
  partyId: id('04'),
  projectStatus: 'active',
  hasDefinition: true,
  definitionVersionId: id('05'),
}
const stamp = stampOf(SCOPE, 'client')

describe('the stamp', () => {
  it('is a digest that names nothing', () => {
    expect(stamp).toMatch(/^[0-9a-f]{64}$/)
  })

  it.each<[string, Partial<ProjectScope>, string | null]>([
    ['a role is given', { roleKeys: ['alpha', 'beta', 'gamma'] }, 'client'],
    ['a role is taken', { roleKeys: ['alpha'] }, 'client'],
    ['a role is changed for another', { roleKeys: ['alpha', 'gamma'] }, 'client'],
    ['two roles become one of both names', { roleKeys: ['alpha,beta'] }, 'client'],
    ['the party is another', { partyId: id('06') }, 'client'],
    ['the party is gone', { partyId: null }, null],
    ['the party is of another kind', {}, 'subcontractor'],
    ['the person becomes an owner of the account', { accountRole: 'owner' }, 'client'],
    ['the membership ends', { isMember: false }, 'client'],
    ['the definition is another', { definitionVersionId: id('07') }, 'client'],
    ['it is another person', { userId: id('08') }, 'client'],
    ['it is another project', { projectId: id('09') }, 'client'],
  ])('changes when %s', (_name, over, kind) => {
    expect(stampOf({ ...SCOPE, ...over }, kind)).not.toBe(stamp)
  })

  it.each<[string, Partial<ProjectScope>]>([
    ['the same is asked again', {}],
    ['the roles come in another order', { roleKeys: ['beta', 'alpha'] }],
    ['a role is named twice', { roleKeys: ['alpha', 'beta', 'alpha'] }],
    ['the account role gives nothing here', { accountRole: 'member' }],
    ['the project is archived', { projectStatus: 'archived' }],
  ])('stays when %s', (_name, over) => {
    expect(stampOf({ ...SCOPE, ...over }, 'client')).toBe(stamp)
  })

  it('changes with the program: a part that starts to run, or answers of another form', () => {
    const today = { form: ANSWER_FORM, runs: RUNS }
    expect(stampOf(SCOPE, 'client', today)).toBe(stamp)
    const others = [
      { ...today, form: ANSWER_FORM + 1 },
      ...(['computed', 'steps', 'rules', 'fills'] as const).map((part) => ({
        ...today,
        runs: { ...RUNS, [part]: !RUNS[part] },
      })),
    ].map((program) => stampOf(SCOPE, 'client', program))
    expect(new Set([stamp, ...others]).size).toBe(6)
  })

  it('does not follow the roles of a membership that has ended', () => {
    const ended = { ...SCOPE, isMember: false }
    expect(stampOf({ ...ended, roleKeys: ['gamma'] }, 'client')).toBe(stampOf(ended, 'client'))
  })
})

describe('reading it', () => {
  const kindIs = (rows: readonly object[]): ReturnType<typeof scriptedDb> =>
    scriptedDb([{ when: /select kind from party/, rows: [...rows] }])

  it('asks for the kind of the party, and for nothing without one', async () => {
    const { tx, statements } = kindIs([{ kind: 'client' }])
    expect(await readStamp(tx, SCOPE)).toBe(stamp)
    expect(statements).toHaveLength(1)
    expect(await readStamp(tx, { ...SCOPE, partyId: null })).toBe(
      stampOf({ ...SCOPE, partyId: null }, null),
    )
    expect(statements).toHaveLength(1)
  })

  it('fails when the party is not there or has no kind', async () => {
    await expect(readStamp(kindIs([]).tx, SCOPE)).rejects.toThrow('party')
    await expect(readStamp(kindIs([{ kind: null }]).tx, SCOPE)).rejects.toThrow('no kind')
  })
})
