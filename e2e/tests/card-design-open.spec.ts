import type { Page } from '@playwright/test'
import {
  cardSection,
  choose,
  designer,
  onCard,
  openCard,
  openDesigner,
  saveCard,
  toSummary,
} from '../src/card-design.ts'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { anyCard, cardLog, fact, tab, writeOnCard } from '../src/record-card.ts'
import { button } from '../src/screens.ts'
import { saved, says } from '../src/weld-cells.ts'

// The page of somebody else that was open before the card was arranged for everybody, and is not loaded anew
// (decision 0032, 7c: D4), with the real server and Chrome.

test.use({ installationName: 'card-design-open' })

test('D4: a page that was open before goes on reading and writing, without what is hidden', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Nur Örnek' })
  const guest = await visitor({ viewport: { width: 1440, height: 900 } })
  await log.joins(guest, person('Ali Taşeron'), 'Taşeron A')
  const { page } = log.owner
  // Of the two tabs of one browser the one that is looked at is in front: Chrome hardly draws the other.
  const [writes, reads] = [guest.page, await guest.context.newPage()]
  await writes.bringToFront()
  await openCard(writes, log)
  await writeOnCard(writes, 'NOI no', 'NOI-1')
  await writeOnCard(writes, 'Weld date', '3.12.2026')
  await saved(writes)
  await reads.bringToFront()
  await openCard(reads, log)
  await expect(fact(anyCard(reads), 'NOI no')).toHaveText('NOI-1')

  await test.step('NOI no is hidden and Fabrication is closed for everybody', async () => {
    await openCard(page, log)
    await openDesigner(page)
    await choose(page, ['NOI no'])
    await button(designer(page), 'Gizle').click()
    await onCard(page, 'Fabrication').click()
    await toSummary(page)
    await saveCard(page)
  })

  /** Gone from the card, without a word of anything being wrong. */
  const isArranged = async (one: Page): Promise<void> => {
    await expect(cardSection(one, 'Yeri')).toBeVisible()
    await expect(cardSection(one, 'Fabrication')).toHaveCount(0)
    for (const name of ['NOI no', 'Weld date'])
      await expect(fact(anyCard(one), name)).toHaveCount(0)
    await expect(one.getByRole('alert')).toHaveCount(0)
  }

  await test.step('what is written where it was hidden meanwhile is saved, and the card is the new one', async () => {
    await writes.bringToFront()
    await expect(cardSection(writes, 'Fabrication')).toBeVisible()
    await writeOnCard(writes, 'NOI no', 'NOI-2')
    await saved(writes)
    await isArranged(writes)
  })

  await test.step('it goes on writing', async () => {
    await writeOnCard(writes, 'Diameter', '14')
    await saved(writes)
    await expect(fact(anyCard(writes), 'Diameter')).toHaveText('14 in')
  })

  await test.step('the other one reads on: the history has what was done to them', async () => {
    await reads.bringToFront()
    await expect(cardSection(reads, 'Fabrication')).toBeVisible()
    await tab(anyCard(reads), 'Geçmiş').click()
    const line = (name: string): ReturnType<Page['locator']> =>
      anyCard(reads).locator('.history-line').filter({ hasText: name })
    await expect(line('NOI no')).toHaveCount(2)
    await expect(line('NOI no').first()).toContainText('NOI-2')
    await expect(line('NOI no').last()).toContainText('NOI-1')
    await expect(line('Weld date')).toContainText('03.12.2026')
    await tab(anyCard(reads), 'Genel').click()
    await isArranged(reads)
    await expect(fact(anyCard(reads), 'Diameter')).toHaveText('14 in')
  })

  await test.step('the table of both has the columns, with what was written', async () => {
    for (const one of [writes, reads]) {
      await one.bringToFront()
      await says(one, 0, 'NOI no', 'NOI-2')
      await says(one, 0, 'Weld date', '03.12.2026')
    }
  })
})
