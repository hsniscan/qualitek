import { useRef, useState, type ReactElement } from 'react'
import type { InstallState } from '../api/install-client.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { AuthForm } from '../auth/use-auth-form.ts'
import { fieldErrorKey, type Locale, type MessageKey, type Translate } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { ClockIcon, PackageIcon, UndoIcon } from '../ui/icons.tsx'
import { LinkButton } from '../ui/parts.tsx'
import { IconTile, ItemRow, RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { installErrorLines, packageLabel, packageNames } from './install-text.ts'
import { effectiveSelection, packagesToSend } from './package-selection.ts'
import { PackagePicker } from './PackagePicker.tsx'
import { useCatalog, type Catalog } from './use-packages.ts'
import type { InstallAttempt, Setup } from './use-setup.ts'

const FORM_ID = 'project-setup'
const LAST_ID = `${FORM_ID}-last`
export const SETUP_HEADING = 'setup-pending-heading'
export const PACKAGES_HEADING = 'packages-installed-heading'

export interface ProjectSetupProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: ProjectsClient
  readonly view: ProjectView
  /** The installation the new project form could not finish, if that is what led here. */
  readonly attempt: InstallAttempt | null
  readonly setup: Setup
  /** Where the packages are chosen, when that is not here. */
  readonly chooseAt?: string
}

/**
 * The packages of a project (decision 0012, section 9): choosing and installing them while setup is
 * pending, the installed list and undoing after that. Showing the controls to the account owner only
 * is a courtesy; the server decides (rule 6).
 */
export function ProjectSetup(props: ProjectSetupProps): ReactElement {
  const { t, locale, client, view, attempt, setup, chooseAt } = props
  const { project, access, install } = view
  const owner = access.accountRole === 'owner'
  const { form } = setup
  const headingRef = useRef<HTMLHeadingElement>(null)
  const waiting = project.setupPending
  const left = project.remainingInstalls
  const canChoose = waiting && owner && project.status === 'active' && left > 0
  const catalog = useCatalog(client, canChoose && chooseAt === undefined)

  // The form this came from knew the packages already: no ids on screen while the list loads.
  const names = packageNames([...(attempt?.offered ?? []), ...catalog.offered], locale)
  const lines = [
    ...errorLines(t, form, (error) => installErrorLines(t, error, names)),
    // The undo button does not know about members (decision 0013, "Bilinen sınırlar").
    ...(form.error?.code === 'install_in_use' ? [t('people_revert_blocked_hint')] : []),
  ]
  // Coming from the new project form: say first that the project itself is there.
  const afterCreate = waiting && form.error !== null && form.error === setup.openedWith

  return (
    <>
      <AlertBox
        lines={afterCreate ? [t('install_failed_after_create'), ...lines] : lines}
        alertRef={form.alertRef}
      />
      {waiting ? (
        <SectionCard
          className="notice"
          headingId={SETUP_HEADING}
          headingRef={headingRef}
          title={t('project_setup_pending')}
          icon={
            <IconTile tone="pending">
              <ClockIcon />
            </IconTile>
          }
        >
          {canChoose && chooseAt !== undefined ? (
            <>
              <p>{t('project_setup_pending_help')}</p>
              <LinkButton kind="secondary" href={chooseAt} icon={<PackageIcon />}>
                {t('install_submit')}
              </LinkButton>
            </>
          ) : canChoose ? (
            <InstallForm
              t={t}
              locale={locale}
              form={form}
              catalog={catalog}
              left={left}
              initial={attempt?.packages ?? null}
              onInstall={setup.install}
            />
          ) : (
            <p>{t(pendingKey(owner, project.status))}</p>
          )}
        </SectionCard>
      ) : (
        <InstalledSection
          t={t}
          locale={locale}
          packages={project.packages}
          install={install}
          owner={owner}
          archived={project.status === 'archived'}
          pending={form.pending}
          confirming={setup.confirming}
          onConfirming={setup.setConfirming}
          onRevert={setup.revert}
        />
      )}
    </>
  )
}

function errorLines(
  t: Translate,
  { error, alertField }: AuthForm,
  linesOf: (error: NonNullable<AuthForm['error']>) => readonly string[],
): readonly string[] {
  if (error === null) return []
  return alertField === null
    ? linesOf(error)
    : [t(fieldErrorKey(alertField.field, alertField.rule))]
}

/** Why there is nothing to choose: someone else's turn, an archived project, or no tries left. */
function pendingKey(
  owner: boolean,
  status: ProjectView['project']['status'],
): 'project_setup_waiting' | 'error_project_archived' | 'error_install_limit_reached' {
  if (!owner) return 'project_setup_waiting'
  return status === 'archived' ? 'error_project_archived' : 'error_install_limit_reached'
}

interface InstallFormProps {
  readonly t: Translate
  readonly locale: Locale
  readonly form: AuthForm
  readonly catalog: Catalog
  readonly left: number
  /** The packages chosen in the new project form, when its installation failed. */
  readonly initial: readonly string[] | null
  readonly onInstall: (packages: readonly string[]) => void
}

function InstallForm(props: InstallFormProps): ReactElement {
  const { t, locale, form, catalog, left, initial, onInstall } = props
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(
    initial === null ? null : new Set(initial),
  )
  const { offered } = catalog
  const last = left === 1
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (offered.length === 0) return
        onInstall(packagesToSend(offered, effectiveSelection(offered, selected)))
      }}
    >
      <p>{t('project_setup_pending_help')}</p>
      <PackagePicker
        t={t}
        locale={locale}
        formId={FORM_ID}
        catalog={catalog}
        selected={selected}
        onSelected={(next) => {
          setSelected(next)
          form.clearField('packages')
        }}
        rule={form.fieldRules.packages}
        invalid={form.invalid.has('packages')}
        inputRef={form.fieldRef}
      />
      <p className="muted">{t('installs_left', { n: left })}</p>
      {last ? (
        <p id={LAST_ID} className="warning">
          {t('install_last_warning')}
        </p>
      ) : null}
      <div className="form-actions">
        <button
          type="submit"
          className="button-primary button-link"
          disabled={form.pending || offered.length === 0}
          aria-describedby={last ? LAST_ID : undefined}
        >
          {t(form.pending ? 'install_pending' : 'install_submit')}
        </button>
      </div>
    </form>
  )
}

interface InstalledSectionProps {
  readonly t: Translate
  readonly locale: Locale
  readonly packages: ProjectView['project']['packages']
  /** Null when the project's definition no longer comes from an installation. */
  readonly install: InstallState | null
  readonly owner: boolean
  readonly archived: boolean
  readonly pending: boolean
  readonly confirming: boolean
  readonly onConfirming: (open: boolean) => void
  readonly onRevert: (install: InstallState) => void
}

function InstalledSection(props: InstalledSectionProps): ReactElement {
  const { t, locale, packages, install, owner } = props
  const headingRef = useRef<HTMLHeadingElement>(null)
  return (
    <SectionCard
      headingId={PACKAGES_HEADING}
      headingRef={headingRef}
      title={t('packages_installed_heading')}
    >
      <RowList className="package-list">
        {packages.map((item) => (
          <ItemRow
            key={item.id}
            icon={
              <IconTile>
                <PackageIcon />
              </IconTile>
            }
            name={packageLabel(item, locale)}
            aside={
              <span className="item-row-detail">
                {t('package_version', { version: item.version })}
              </span>
            }
          />
        ))}
      </RowList>
      {owner && install !== null ? (
        <div className="card-footer">
          <p className="muted">{t('installs_left', { n: install.remainingInstalls })}</p>
          <RevertControl {...props} install={install} />
        </div>
      ) : null}
    </SectionCard>
  )
}

/**
 * Why there is no undo button. The server only says that it cannot be undone, not why, so apart
 * from what the page can see for itself the note names what it may be.
 */
function blockedKey(install: InstallState, archived: boolean): MessageKey | null {
  if (install.remainingInstalls === 0) return 'error_revert_limit_reached'
  if (install.canRevert) return null
  return archived ? 'error_project_archived' : 'revert_unavailable'
}

/** Undo, behind a question; a note instead of the button where it cannot be done. */
function RevertControl(
  props: InstalledSectionProps & { readonly install: InstallState },
): ReactElement {
  const { t, install, archived, pending, confirming, onConfirming, onRevert } = props
  const blocked = blockedKey(install, archived)
  if (blocked !== null) return <p className="card-footer-note">{t(blocked)}</p>
  return (
    <>
      <button
        type="button"
        className="button-secondary button-link"
        // Not `disabled`: focus comes back here when the browser closes the question by itself.
        aria-disabled={pending}
        onClick={() => {
          if (!pending) onConfirming(true)
        }}
      >
        <UndoIcon />
        {t(pending ? 'revert_pending' : 'revert_open')}
      </button>
      {confirming ? (
        <ConfirmDialog
          title={t('revert_confirm_title')}
          confirmLabel={t(pending ? 'revert_pending' : 'revert_open')}
          cancelLabel={t('cancel')}
          pending={pending}
          onConfirm={() => {
            onRevert(install)
          }}
          onCancel={() => {
            onConfirming(false)
          }}
        >
          <p>{t('revert_confirm_text')}</p>
          <p>{t('revert_confirm_cost', { n: install.remainingInstalls })}</p>
          {install.remainingInstalls === 1 ? (
            <p className="warning">{t('install_last_warning')}</p>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  )
}
