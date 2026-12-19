import { useEffect, useState, type ReactElement } from 'react'
import type { HealthState } from './health-client.ts'
import { translate, type Locale, type MessageKey } from './messages.ts'

export interface AppProps {
  readonly locale: Locale
  readonly loadHealth: () => Promise<HealthState>
}

type ServiceStatus = 'checking' | 'up' | 'unreachable'

interface ServiceRow {
  readonly service: 'api' | 'database'
  readonly labelKey: MessageKey
  readonly status: ServiceStatus
}

const STATUS_KEY: Readonly<Record<ServiceStatus, MessageKey>> = {
  checking: 'status_checking',
  up: 'status_up',
  unreachable: 'status_unreachable',
}

function apiStatus(state: HealthState): ServiceStatus {
  if (state.kind === 'loading') return 'checking'
  return state.kind === 'ready' ? 'up' : 'unreachable'
}

function databaseStatus(state: HealthState): ServiceStatus {
  if (state.kind === 'loading') return 'checking'
  return state.kind === 'ready' ? state.report.database : 'unreachable'
}

export function App({ locale, loadHealth }: AppProps): ReactElement {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' })
  const t = (key: MessageKey): string => translate(locale, key)

  useEffect(() => {
    let active = true
    void loadHealth().then((state) => {
      if (active) setHealth(state)
    })
    return () => {
      active = false
    }
  }, [loadHealth])

  const rows: readonly ServiceRow[] = [
    { service: 'api', labelKey: 'api_label', status: apiStatus(health) },
    { service: 'database', labelKey: 'database_label', status: databaseStatus(health) },
  ]

  return (
    <main>
      <h1>{t('app_title')}</h1>
      <p>{t('app_running')}</p>
      <h2>{t('health_heading')}</h2>
      <dl>
        {rows.map(({ service, labelKey, status }) => (
          <div key={service} data-service={service} data-status={status}>
            <dt>{t(labelKey)}</dt>
            <dd>{t(STATUS_KEY[status])}</dd>
          </div>
        ))}
      </dl>
      {health.kind === 'ready' && (
        <p>
          {t('checked_at_label')}:{' '}
          <time dateTime={health.report.checked_at}>{health.report.checked_at}</time>
        </p>
      )}
    </main>
  )
}
