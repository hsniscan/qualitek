import { act } from 'react'

// What the tests of the pages with a list of projects share.

/** A part of the page or a card, by its heading. */
export function section(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('section[aria-labelledby]')].find(
    (one) =>
      document.getElementById(one.getAttribute('aria-labelledby') ?? '')?.textContent === name,
  )
  if (found === undefined) throw new Error(`no section "${name}"`)
  return found
}

/** What every row of a project says, as it is read out. */
export const rowsOf = (place: Element): readonly string[] =>
  [...place.querySelectorAll('li.project-row, li.account-project')].map((row) =>
    row.textContent.replace(/\s+/g, ' ').trim(),
  )

/** Opens the archived projects of a card, as a press does; gives back their heading. */
export function openArchived(place: Element, count: number): Element {
  const details = place.querySelector<HTMLDetailsElement>('details.collapsed')
  const heading = details?.querySelector('summary > *')
  if (details === null || heading?.textContent !== `Arşivlenen projeler (${String(count)})`) {
    throw new Error(`no ${String(count)} archived projects here`)
  }
  act(() => {
    details.open = true
    details.dispatchEvent(new Event('toggle'))
  })
  return heading
}
