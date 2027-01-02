import { useState, type ReactElement } from 'react'
import type { MenuModule, MenuView } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { modulePath, type CardAt } from '../routing/routing.ts'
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
  /** Beside the table; its address names the tab, also where that of the table did not. */
  readonly card: CardAt | null
  /** As in TableScreenProps. */
  readonly onRights: TableOwner['onRights']
  readonly onOtherPerson: TableOwner['onOtherPerson']
  readonly timeZone: string
  readonly projectCode?: string | null
  readonly onSignInAgain: () => void
}

interface Shown {
  readonly at: string | null
  readonly ids: readonly string[]
  /** The one that was open last. */
  readonly open: string | null
}

/** One module: its name and tabs, and the view that is open. The definition says all of it. */
export function ModulePage(props: ModulePageProps): ReactElement {
  const { t, locale, clients, projectId, person, module, card, onRights, onOtherPerson } = props
  const { timeZone, onSignInAgain } = props
  /** The tables that were open at this address: what is typed in a window over one outlives its place in the menu. */
  const [shown, setShown] = useState<Shown>({ at: props.viewId, ids: [], open: null })
  // With a card over it they are where they were.
  const viewId = card !== null && props.viewId === shown.open ? shown.at : props.viewId
  const before = shown.at === viewId ? shown : { at: viewId, ids: [], open: null }
  const find = (wanted: string | null): MenuView | undefined =>
    module?.views.find(({ id }) => id === wanted)
  // An address that names no table: they stay in the one they are in, whichever is given to them before it.
  const view =
    viewId === null ? (find(before.open) ?? (module && firstView(module, hasScreen))) : find(viewId)
  const isReady = view !== undefined && hasScreen(view.type)
  const open = isReady ? view.id : before.open
  const ids = isReady && !before.ids.includes(view.id) ? [view.id, ...before.ids] : before.ids
  if (shown.at !== viewId || ids !== before.ids || open !== before.open)
    setShown({ at: viewId, ids, open })
  const description = view?.description ? labelText(view.description, locale, '') : null
  // In one list, with the page in it or not: each stays the one it was.
  const tables = ids.map((id) => (
    <TableScreen
      key={id}
      {...{ t, locale, clients, projectId, person, onRights, onOtherPerson }}
      {...{ timeZone, onSignInAgain }}
      projectCode={props.projectCode ?? null}
      viewId={id}
      moduleId={module?.id ?? null}
      card={id === view?.id ? card : null}
      isGone={id !== view?.id}
      description={id === view?.id ? description : null}
    />
  ))
  if (module === undefined || view === undefined) {
    return (
      <>
        <ModuleNotFound t={t} />
        {tables}
      </>
    )
  }

  const name = labelText(module.label, locale, module.id)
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
      {tables}
      {isReady ? null : (
        <WaitingScreen
          t={t}
          name={labelText(view.label, locale, view.id)}
          description={description}
        />
      )}
    </>
  )
}
