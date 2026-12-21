import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HealthState } from '../health-client.ts'
import { format, messages, type Locale, type MessageKey } from '../messages.ts'
import { SystemStatus } from './SystemStatus.tsx'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
})

async function render(
  loadHealth: () => Promise<HealthState>,
  locale: Locale = 'tr',
): Promise<void> {
  await act(async () => {
    root.render(<SystemStatus locale={locale} loadHealth={loadHealth} timeZone="UTC" />)
    await Promise.resolve()
  })
}

const renderWith = (state: HealthState, locale: Locale = 'tr'): Promise<void> =>
  render(() => Promise.resolve(state), locale)

interface Row {
  readonly label: string | null | undefined
  readonly value: string | null | undefined
  readonly status: string | null | undefined
}

/** Reads one status row by its stable data-service hook: label (dt), value (dd), data-status. */
function row(service: 'api' | 'database'): Row {
  const element = container.querySelector(`[data-service="${service}"]`)
  return {
    label: element?.querySelector('dt')?.textContent,
    value: element?.querySelector('dd')?.textContent,
    status: element?.getAttribute('data-status'),
  }
}

const label = (key: MessageKey): string => messages.tr[key]

const report = {
  status: 'ok',
  api: 'up',
  database: 'up',
  checked_at: '2026-01-02T03:04:05.000Z',
} as const

describe('SystemStatus', () => {
  it('always says the application is running', async () => {
    await renderWith({ kind: 'api_unreachable' })

    expect(container.textContent).toContain(label('app_running'))
  })

  it('shows both rows as checking while health is loading', async () => {
    await render(() => new Promise<HealthState>(() => undefined))

    expect(row('api')).toEqual({
      label: label('api_label'),
      value: label('status_checking'),
      status: 'checking',
    })
    expect(row('database')).toEqual({
      label: label('database_label'),
      value: label('status_checking'),
      status: 'checking',
    })
  })

  it('shows api up and database up', async () => {
    await renderWith({ kind: 'ready', report })

    expect(row('api')).toMatchObject({ value: label('status_up'), status: 'up' })
    expect(row('database')).toMatchObject({ value: label('status_up'), status: 'up' })
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe(report.checked_at)
  })

  it('shows api up and database unreachable', async () => {
    await renderWith({
      kind: 'ready',
      report: { ...report, status: 'degraded', database: 'unreachable' },
    })

    expect(row('api')).toMatchObject({ value: label('status_up'), status: 'up' })
    expect(row('database')).toMatchObject({
      value: label('status_unreachable'),
      status: 'unreachable',
    })
  })

  it('shows both rows unreachable when the api cannot be reached', async () => {
    await renderWith({ kind: 'api_unreachable' })

    expect(row('api')).toMatchObject({ value: label('status_unreachable'), status: 'unreachable' })
    expect(row('database')).toMatchObject({
      value: label('status_unreachable'),
      status: 'unreachable',
    })
    expect(container.querySelector('time')).toBeNull()
  })

  it.each([
    ['tr', '2 Oca 2026 03:04'],
    ['en', 'Jan 2, 2026, 3:04 AM'],
  ] as const)('formats the last check time in the page language (%s)', async (locale, shown) => {
    await renderWith({ kind: 'ready', report }, locale)

    const time = container.querySelector('time')
    expect(time?.getAttribute('datetime')).toBe(report.checked_at)
    expect(time?.textContent).toBe(shown)
    expect(time?.parentElement?.textContent).toBe(format(locale, 'checked_at', { time: shown }))
  })

  it('shows the raw value when the check time cannot be read as a date', async () => {
    await renderWith({ kind: 'ready', report: { ...report, checked_at: 'not a date' } })

    expect(container.querySelector('time')?.textContent).toBe('not a date')
  })
})
