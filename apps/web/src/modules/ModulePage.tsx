import type { ReactElement } from 'react'
import type { MenuModule } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { modulePath } from '../routing/routing.ts'
import { firstView } from '../shell/menu-model.ts'
import { Disclosure } from '../ui/Disclosure.tsx'
import { ClockIcon, InfoIcon } from '../ui/icons.tsx'
import { PageHeading } from '../ui/page-heading.tsx'
import { PageHeader } from '../ui/parts.tsx'
import { IconTile } from '../ui/rows.tsx'
import { labelText } from '../ui/show.ts'
import { ModuleTabs } from './ModuleTabs.tsx'
import { hasScreen } from './ready-views.ts'
import { TableScreen } from './TableScreen.tsx'
import type { TableClients, TableOwner } from './use-table.ts'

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

/** What the section is for, where the screen itself is there: one press away, over the page. */
function AboutSection({ t, text }: { readonly t: Translate; readonly text: string }): ReactElement {
  return (
    <Disclosure
      className="module-info"
      buttonClass="module-info-button"
      button={<InfoIcon />}
      label={t('module_about')}
    >
      <p>{text}</p>
    </Disclosure>
  )
}

export interface ModulePageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly clients: TableClients
  readonly projectId: string
  /** Who is signed in here: what they save is saved on their behalf. */
  readonly person: string
  /** Undefined: the menu has no module by the id of the address. */
  readonly module: MenuModule | undefined
  /** The tab of the address; null for the one the module opens with. */
  readonly viewId: string | null
  /** As in TableScreenProps. */
  readonly onRights: TableOwner['onRights']
  readonly onOtherPerson: TableOwner['onOtherPerson']
  readonly timeZone: string
  readonly onSignInAgain: () => void
}

/** One module: its name and tabs, and the view that is open. The definition says all of it. */
export function ModulePage(props: ModulePageProps): ReactElement {
  const { t, locale, clients, projectId, person, module, viewId, onRights, onOtherPerson } = props
  const { timeZone, onSignInAgain } = props
  const view =
    module === undefined || viewId === null
      ? module && firstView(module, hasScreen)
      : module.views.find(({ id }) => id === viewId)
  if (module === undefined || view === undefined) return <ModuleNotFound t={t} />

  const name = labelText(module.label, locale, module.id)
  const description = view.description && labelText(view.description, locale, '')
  const isReady = hasScreen(view.type)
  return (
    <>
      <div className="module-title">
        <div className="module-name">
          <PageHeading>{name}</PageHeading>
          {isReady && description !== null ? (
            // One per tab: another tab is about something else.
            <AboutSection key={view.id} t={t} text={description} />
          ) : null}
        </div>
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
      {isReady ? (
        <TableScreen
          key={view.id}
          {...{ t, locale, clients, projectId, person, description, onRights, onOtherPerson }}
          {...{ timeZone, onSignInAgain }}
          viewId={view.id}
        />
      ) : (
        <WaitingScreen
          t={t}
          name={labelText(view.label, locale, view.id)}
          description={description}
        />
      )}
    </>
  )
}
