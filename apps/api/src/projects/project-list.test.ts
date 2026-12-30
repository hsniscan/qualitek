import { expect, it } from 'vitest'
import { projectList } from './project-list.ts'

// Each list is a question of its own to the database; something may happen between two of them.

it('an account closed between the two questions is a closed one, with nothing of it left open', () => {
  const account = { id: 'a1', name: 'Örnek Yapı', status: 'active', role: 'owner' } as const
  const reopenUntil = new Date('2027-01-29T11:20:00.000Z')
  const list = projectList(
    [account, { ...account, id: 'a2' }],
    [],
    [],
    [{ id: 'a1', name: 'Örnek Yapı', reopenUntil }],
    { canCreateAccount: false, hasSample: false },
  )
  expect(list).toMatchObject({
    accounts: [{ id: 'a2' }],
    closedAccounts: [{ id: 'a1', reopenUntil: '2027-01-29T11:20:00.000Z' }],
  })
})
