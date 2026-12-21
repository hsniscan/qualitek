import { useEffect, useState, type ReactElement } from 'react'
import type { HealthState } from '../health-client.ts'
import { translate, type Locale, type MessageKey } from '../messages.ts'

export interface SystemStatusProps {
  readonly locale: Locale
  readonly loadHealth: () => Promise<HealthState>
  /** IANA time zone for the "last checked" time; the browser's own when left out (tests fix it). */
  readonly timeZone?: string
  /** Inside a disclosure whose summary already names it: no heading of its own. */
  readonly headingHidden?: boolean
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

const TIME_PLACEHOLDER = '{time}'

/** Date and time (no seconds) in the page language; the raw value if it is not a date. */
function formatCheckedAt(value: string, locale: Locale, timeZone: string | undefined): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(date)
}

/** "Son denetim: {time}" with the time as a <time> element; the template keeps the punctuation. */
function CheckedAt(props: {
  readonly template: string
  readonly value: string
  readonly shown: string
}): ReactElement {
  const at = props.template.indexOf(TIME_PLACEHOLDER)
  const before = at < 0 ? props.template : props.template.slice(0, at)
  const after = at < 0 ? '' : props.template.slice(at + TIME_PLACEHOLDER.length)
  return (
    <p className="muted">
      {before}
      <time dateTime={props.value}>{props.shown}</time>
      {after}
    </p>
  )
}

/** API and database status, kept visible on the home page (Job 0 health check). */
export function SystemStatus({
  locale,
  loadHealth,
  timeZone,
  headingHidden = false,
}: SystemStatusProps): ReactElement {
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
    <section
      className="panel"
      aria-labelledby={headingHidden ? undefined : 'system-status-heading'}
      aria-label={headingHidden ? t('health_heading') : undefined}
    >
      {headingHidden ? null : <h2 id="system-status-heading">{t('health_heading')}</h2>}
      <p className="muted">{t('app_running')}</p>
      <dl className="status-list">
        {rows.map(({ service, labelKey, status }) => (
          <div key={service} data-service={service} data-status={status}>
            <dt>{t(labelKey)}</dt>
            <dd>{t(STATUS_KEY[status])}</dd>
          </div>
        ))}
      </dl>
      {health.kind === 'ready' && (
        <CheckedAt
          template={t('checked_at')}
          value={health.report.checked_at}
          shown={formatCheckedAt(health.report.checked_at, locale, timeZone)}
        />
      )}
    </section>
  )
}
