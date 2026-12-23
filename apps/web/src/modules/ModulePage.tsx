import type { ReactElement } from 'react'
import type { MenuModule } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { modulePath } from '../routing/routing.ts'
import { firstView } from '../shell/menu-model.ts'
import { ClockIcon } from '../ui/icons.tsx'
import { PageHeading } from '../ui/page-heading.tsx'
import { PageHeader } from '../ui/parts.tsx'
import { IconTile } from '../ui/rows.tsx'
import { labelText } from '../ui/show.ts'
import { ModuleTabs } from './ModuleTabs.tsx'
import { hasScreen } from './ready-views.ts'

/** Missing and closed to the person look the same (decision 0017, section 2); the menu stays. */
function ModuleNotFound({ t }: { readonly t: Translate }): ReactElement {
  return (
    <>
      <PageHeader title={t('module_label')} />
      <AlertBox lines={[t('module_not_found')]} />
    </>
  )
}

interface WaitingScreenProps {
  readonly t: Translate
  readonly name: string
  /** What the section is for; null when its package does not say. */
  readonly description: string | null
}

/**
 * In place of a screen the program does not have yet: no empty table, no sample row, nothing to
 * press, for any of them would be taken for the real thing (decision 0017, section 7). What the
 * section is for comes first, and open: the person has nothing else here to tell it by.
 */
function WaitingScreen({ t, name, description }: WaitingScreenProps): ReactElement {
  return (
    <>
      {description === null ? null : <p className="module-about">{description}</p>}
      <section className="card card-plain module-waiting" aria-labelledby="module-waiting-heading">
        <IconTile tone="pending">
          <ClockIcon />
        </IconTile>
        <h2 id="module-waiting-heading">{t('module_waiting_title')}</h2>
        <p>{t('module_waiting_text', { name })}</p>
      </section>
    </>
  )
}

export interface ModulePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projectId: string
  /** Undefined: the menu has no module by the id of the address. */
  readonly module: MenuModule | undefined
  /** The tab of the address; null for the one the module opens with. */
  readonly viewId: string | null
}

/** One module: its name and tabs, and the view that is open. The definition says all of it. */
export function ModulePage(props: ModulePageProps): ReactElement {
  const { t, locale, projectId, module, viewId } = props
  const view =
    module === undefined || viewId === null
      ? module && firstView(module, hasScreen)
      : module.views.find(({ id }) => id === viewId)
  if (module === undefined || view === undefined) return <ModuleNotFound t={t} />

  const name = labelText(module.label, locale, module.id)
  return (
    <>
      <div className="module-title">
        <PageHeading>{name}</PageHeading>
        {/* A single view is the module itself: a lone tab would only repeat the heading. */}
        {module.views.length === 1 ? null : (
          <ModuleTabs
            t={t}
            module={name}
            active={view.id}
            tabs={module.views.map(({ id, label }) => ({
              id,
              name: labelText(label, locale, id),
              // The open tab leads to the address it is open at: pressing it changes nothing.
              href: modulePath(projectId, module.id, id === view.id ? (viewId ?? undefined) : id),
            }))}
          />
        )}
      </div>
      <WaitingScreen
        t={t}
        name={labelText(view.label, locale, view.id)}
        description={view.description && labelText(view.description, locale, '')}
      />
    </>
  )
}
