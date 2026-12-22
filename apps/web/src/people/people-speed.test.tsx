import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { messages } from '../messages.ts'
import { button, click, input, select, setupDom, type } from '../test/harness.tsx'
import {
  accountPeople,
  accountPerson,
  accountPersonProject,
  invitation,
  member,
  party,
} from '../test/people-fixtures.ts'
import { user } from '../test/harness.tsx'
import {
  buttonIn,
  openAccountPeople,
  openProjectPeople,
  owner,
  people,
  roleBox,
  row,
} from './test-support.ts'

// Decision 0013, section 14: 500 members and 200 parties. jsdom is many times slower than a
// browser, so these limits only catch something that grows out of hand; the numbers of decision
// 0009 are measured in Chrome.

const tr = messages.tr
const getContainer = setupDom()
const many = <T,>(count: number, make: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index))

const crowd = people({
  members: [
    owner,
    ...many(499, (i) =>
      member({
        id: `m-${String(i)}`,
        userId: `u-${String(i)}`,
        displayName: `Kişi ${String(i)}`,
        email: `kisi-${String(i)}@ornek.test`,
        roleKeys: ['checker'],
      }),
    ),
  ],
  invitations: many(100, (i) =>
    invitation({ id: `i-${String(i)}`, email: `davetli-${String(i)}@ornek.test` }),
  ),
  parties: [
    party(),
    ...many(199, (i) => party({ id: `p-${String(i)}`, name: `Taraf ${String(i)}` })),
  ],
})

async function timed(what: string, limit: number, work: () => void | Promise<void>): Promise<void> {
  const from = performance.now()
  await work()
  const spent = performance.now() - from
  process.stdout.write(`[perf] ${what}: ${spent.toFixed(0)} ms (jsdom)\n`)
  expect(spent, what).toBeLessThan(limit)
}

describe('the largest project', () => {
  it('is drawn once, and pressing a button does not draw it all again', async () => {
    await timed('500 members, 100 invitations, 200 parties', 12_000, async () => {
      await openProjectPeople({ people: crowd })
    })
    expect(getContainer().querySelectorAll('.person-row')).toHaveLength(800)

    await timed('opening the invitation form', 3_000, () => click(button(tr.invite_form_open)))
    expect(select(tr.party_label).options).toHaveLength(201)

    const last = row('Kişi 498')
    await timed('typing ten letters', 1_500, () => {
      for (const at of many(10, (i) => i)) type(input(tr.email_label), 'x'.repeat(at + 1))
    })
    // The rows are still the same elements.
    expect(row('Kişi 498')).toBe(last)

    await timed('opening the last member', 3_000, () =>
      click(buttonIn(last, tr.people_change_open)),
    )
    expect(roleBox('checker').checked).toBe(true)
  }, 40_000)
})

describe('the largest company account', () => {
  it('is drawn with 500 people in ten projects each', async () => {
    const projects = many(10, (i) => accountPersonProject({ id: `pr-${String(i)}` }))
    const me = accountPerson({ userId: user.id, displayName: user.displayName })
    const others = many(499, (i) =>
      accountPerson({
        userId: `u-${String(i)}`,
        displayName: `Kişi ${String(i)}`,
        isOwner: false,
        projects,
      }),
    )
    await timed('500 people in the company account', 15_000, async () => {
      await openAccountPeople({ people: accountPeople({ people: [me, ...others] }) })
    })
    expect(getContainer().querySelectorAll('.person-row')).toHaveLength(500)
    act(() => {
      buttonIn(row('Kişi 498'), tr.account_owner_add_open).focus()
    })
    await timed('asking about the last person', 3_000, () =>
      click(buttonIn(row('Kişi 498'), tr.account_owner_add_open)),
    )
    expect(document.querySelector('dialog')?.textContent).toContain('Kişi 498')
  }, 40_000)
})
