import { useState, type ReactElement, type RefObject } from 'react'
import type { InstallState } from '../api/install-client.ts'
import type { ProjectView } from '../api/projects-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { AuthForm } from '../auth/use-auth-form.ts'
import { fieldErrorKey, type Locale, type MessageKey, type Translate } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { installErrorLines, packageLabel, packageNames } from './install-text.ts'
import { effectiveSelection, packagesToSend } from './package-selection.ts'
import { PackagePicker } from './PackagePicker.tsx'
import { useCatalog, type Catalog } from './use-packages.ts'
import { useSetup, type SetupOptions } from './use-setup.ts'

const FORM_ID = 'project-setup'
const LAST_ID = `${FORM_ID}-last`

export interface ProjectSetupProps extends SetupOptions {
  readonly t: Translate
  readonly locale: Locale
}

/**
 * The packages part of the project page (decision 0012, section 9): choosing and installing while
 * setup is pending, the installed list and undoing after that. Showing the controls to the account
 * owner only is a courtesy; the server decides (rule 6).
 */
export function ProjectSetup(props: ProjectSetupProps): ReactElement {
  const { t, locale, client, view, attempt } = props
  const { project, access, install } = view
  const owner = access.accountRole === 'owner'
  const setup = useSetup(props)
  const { form, headingRef } = setup
  const waiting = project.setupPending
  const left = project.remainingInstalls
  const canChoose = waiting && owner && project.status === 'active' && left > 0
  const catalog = useCatalog(client, canChoose)

  // The form this came from knew the packages already: no ids on screen while the list loads.
  const names = packageNames([...(attempt?.offered ?? []), ...catalog.offered], locale)
  const lines = errorLines(t, form, (error) => installErrorLines(t, error, names))
  // Coming from the new project form: say first that the project itself is there.
  const afterCreate = waiting && form.error !== null && form.error === setup.arrival

  return (
    <>
      <AlertBox
        lines={afterCreate ? [t('install_failed_after_create'), ...lines] : lines}
        alertRef={form.alertRef}
      />
      {waiting ? (
        <section className="notice" aria-labelledby="setup-pending-heading">
          <h2 id="setup-pending-heading" ref={headingRef} tabIndex={-1}>
            {t('project_setup_pending')}
          </h2>
          {canChoose ? (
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
        </section>
      ) : (
        <InstalledSection
          t={t}
          locale={locale}
          headingRef={headingRef}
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
      <p>{t('installs_left', { n: left })}</p>
      {last ? <p id={LAST_ID}>{t('install_last_warning')}</p> : null}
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
  readonly headingRef: RefObject<HTMLHeadingElement | null>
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
  const { t, locale, headingRef, packages, install, owner } = props
  return (
    <section className="panel" aria-labelledby="packages-installed-heading">
      <h2 id="packages-installed-heading" ref={headingRef} tabIndex={-1}>
        {t('packages_installed_heading')}
      </h2>
      <ul className="package-list">
        {packages.map((item) => (
          <li key={item.id} className="package-row">
            <span className="package-name">{packageLabel(item, locale)}</span>{' '}
            <span className="muted">{t('package_version', { version: item.version })}</span>
          </li>
        ))}
      </ul>
      {owner && install !== null ? (
        <>
          <p>{t('installs_left', { n: install.remainingInstalls })}</p>
          <RevertControl {...props} install={install} />
        </>
      ) : null}
    </section>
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
  if (blocked !== null) return <p className="muted">{t(blocked)}</p>
  return (
    <>
      <button
        type="button"
        className="button-secondary"
        // Not `disabled`: focus comes back here when the browser closes the question by itself.
        aria-disabled={pending}
        onClick={() => {
          if (!pending) onConfirming(true)
        }}
      >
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
          {install.remainingInstalls === 1 ? <p>{t('install_last_warning')}</p> : null}
        </ConfirmDialog>
      ) : null}
    </>
  )
}
