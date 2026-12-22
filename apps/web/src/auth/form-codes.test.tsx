import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ApiResult, ErrorCode, FormField } from '../api/contract.ts'
import { flush } from '../test/harness.tsx'
import { useAuthForm } from './use-auth-form.ts'

// Which refusals the shared form shows under a field: "this name is taken" is about the name.

const ORDER: readonly FormField[] = ['name']
let container: HTMLDivElement
let root: Root

function NameForm({ code }: { readonly code: ErrorCode }): ReactElement {
  const form = useAuthForm(ORDER)
  const refuse = (): Promise<ApiResult<never>> =>
    Promise.resolve({ ok: false, error: { code, fields: [], retryAfterSeconds: null } })
  return (
    <>
      <output>{`${form.fieldCodes.name ?? '-'} ${form.error?.code ?? '-'}`}</output>
      <input ref={form.fieldRef('name')} aria-invalid={form.invalid.has('name')} />
      <button
        type="button"
        onClick={() => {
          void form.run([], refuse, () => undefined)
        }}
      />
    </>
  )
}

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
})

describe('a refusal about the name', () => {
  it.each([
    ['party_name_taken', 'party_name_taken -', true],
    ['limit_reached', '- limit_reached', false],
  ] as const)('%s', async (code, shown, underField) => {
    act(() => {
      root.render(<NameForm code={code} />)
    })
    act(() => {
      container.querySelector('button')?.click()
    })
    await flush()

    const field = container.querySelector('input')
    expect(container.querySelector('output')?.textContent).toBe(shown)
    expect(field?.getAttribute('aria-invalid')).toBe(String(underField))
    expect(document.activeElement === field).toBe(underField)
  })
})
