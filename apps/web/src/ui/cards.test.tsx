import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { translator } from '../messages.ts'
import { InfoList } from './InfoList.tsx'
import { StatusTag } from './parts.tsx'
import { ItemRow, LinkRow, RowList } from './rows.tsx'
import { SectionCard } from './SectionCard.tsx'

// The shared pieces that the people and invitation pages will be built from.

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  window.history.replaceState(null, '', '/')
})

const show = (element: ReactElement): void => {
  act(() => {
    root.render(element)
  })
}

describe('StatusTag', () => {
  it.each(['neutral', 'pending', 'ok', 'error'] as const)('says its word in tone %s', (tone) => {
    show(<StatusTag tone={tone}>Süresi geçti</StatusTag>)
    const tag = container.querySelector('.tag')
    expect(tag?.className).toBe(`tag tag-${tone}`)
    expect(tag?.textContent).toBe('Süresi geçti')
  })
})

describe('SectionCard', () => {
  it('is a region named by its heading; the heading takes focus only when it is asked for', () => {
    show(
      <SectionCard headingId="a" title="Üyeler" aside="3" action={<button type="button">+</button>}>
        <p>içerik</p>
      </SectionCard>,
    )
    const section = container.querySelector('section')
    const heading = container.querySelector('h2')
    expect(section?.getAttribute('aria-labelledby')).toBe('a')
    expect(heading?.id).toBe('a')
    expect(heading?.textContent).toBe('Üyeler')
    expect(heading?.hasAttribute('tabindex')).toBe(false)
  })
})

describe('LinkRow', () => {
  it('opens its page inside the app', () => {
    show(
      <RowList>
        <LinkRow href="/projects/x?y=1" name="Kuzey">
          <span>K-01</span>
        </LinkRow>
      </RowList>,
    )
    const links = container.querySelectorAll('ul > li a')
    expect(links).toHaveLength(1)
    expect(links[0]?.getAttribute('title')).toBe('Kuzey')
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      links[0]?.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(`${window.location.pathname}${window.location.search}`).toBe('/projects/x?y=1')
  })
})

describe('ItemRow', () => {
  it('keeps name, detail and what is on the right apart when read as text', () => {
    show(
      <RowList>
        <ItemRow name="Birinci Kişi" detail="birinci@ornek.test" aside={<span>Etkin</span>} />
        <ItemRow name="İkinci Kişi" />
      </RowList>,
    )
    const [first, second] = container.querySelectorAll('li')
    expect(first?.querySelector('.item-row-detail')?.textContent).toBe('birinci@ornek.test')
    expect(first?.textContent).toMatch(/ Etkin$/)
    expect(second?.querySelector('.item-row-detail')).toBeNull()
  })
})

describe('InfoList', () => {
  it.each([
    ['tr', 'Belirtilmemiş'],
    ['en', 'Not specified'],
  ] as const)('says in %s what is missing', (locale, words) => {
    show(
      <InfoList
        t={translator(locale)}
        items={[
          { term: 'Kod', value: null },
          { term: 'Ad', value: 'Kuzey' },
        ]}
      />,
    )
    const pairs = [...container.querySelectorAll('dl > div')].map((pair) => [
      pair.querySelector('dt')?.textContent,
      pair.querySelector('dd')?.textContent,
    ])
    expect(pairs).toEqual([
      ['Kod', words],
      ['Ad', 'Kuzey'],
    ])
  })
})
