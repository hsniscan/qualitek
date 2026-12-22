import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '../test/harness.tsx'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'
import { followLink, useLocation } from './routing.ts'

// What the app knows as "the address": an invitation key after "#" is not part of it.

let container: HTMLDivElement
let root: Root

function Address(): ReactElement {
  return (
    <>
      <output>{useLocation()}</output>
      <a href={`/invite?a=1#${INVITE_TOKEN}`} onClick={followLink}>
        x
      </a>
    </>
  )
}

const shown = (): string | undefined => container.querySelector('output')?.textContent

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

describe('useLocation and the part after #', () => {
  it('leaves it out on the first page and when it changes', () => {
    window.history.replaceState(null, '', `/invite#${INVITE_TOKEN}`)
    act(() => {
      root.render(<Address />)
    })
    expect(shown()).toBe('/invite')

    act(() => {
      window.history.replaceState(null, '', `/invite#${INVITE_TOKEN}2`)
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(shown()).toBe('/invite')
  })

  it('leaves it out when an in-app link carries it', () => {
    act(() => {
      root.render(<Address />)
    })
    act(() => {
      container.querySelector('a')?.click()
    })
    expect(shown()).toBe('/invite?a=1')
    expect(window.location.hash).toBe('')
  })
})
