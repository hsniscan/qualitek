import { useCallback, useState } from 'react'
import type { RolesClient } from '../api/roles-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { LoadedStore } from '../people/use-loaded.ts'
import { usePageVoice, type PageVoice } from '../people/use-page-voice.ts'
import {
  copiedRights,
  firstLanguage,
  grantsChange,
  isPlainCopy,
  newRoleChange,
  onTopOf,
  sameRights,
  type NewRole,
  type RoleEdit,
} from './draft.ts'
import { giveableOf } from './giveable.ts'
import { emptyRights, rightsOf, type Rights } from './grants.ts'
import { useRoleChange, type OnDone, type RoleChanges } from './use-role-change.ts'
import type { RolesData } from './use-roles.ts'

export const ROLE_HEADING = 'role-heading'
export const RENAME_BUTTON = 'role-rename'
/** Why nothing on the page can be changed: it is read only, or the project is archived. */
export const PAGE_CLOSED = 'roles-closed'
/** Why the role stays, with its management permission: no other has that. */
export const ONLY_ADMIN = 'role-only-admin'
/** Why no other new role can be started: one is open. */
export const WAITING = 'roles-waiting'
/** The place of the role that is being made, in the list and beside it. */
export const NEW = 'new'
export const listItemId = (role: string): string => `role-item-${role}`

export interface RolesPageState {
  readonly voice: PageVoice
  readonly changes: RoleChanges
  /** The role that is open, or NEW; null: the first of the list. */
  readonly place: string | null
  /** The role that is being made; it waits in the list while another one is looked at. */
  readonly draft: NewRole | null
  /** On a narrow screen one of the two is shown; on a wide one both are. */
  readonly inside: boolean
  readonly renaming: boolean
  /** Whether boxes of a role that is no longer there were changed. */
  readonly lostEdit: boolean
  readonly hasEdit: (role: string) => boolean
  readonly rightsOfRole: (role: string) => Rights | null
  /** Modules somebody has closed in this role, or in the new one, and not saved. */
  readonly closedHere: (place: string | null) => readonly string[]
  readonly select: (place: string) => void
  readonly backToList: () => void
  readonly change: (role: string, rights: Rights) => void
  readonly drop: (role: string) => void
  readonly begin: (from: string | null) => void
  readonly draftNew: (draft: NewRole) => void
  readonly dropNew: () => void
  readonly rename: (open: boolean) => void
  readonly save: (role: string) => void
  /** Only once everything it needs has been filled in. */
  readonly saveNew: (draft: NewRole) => void
}

type Edits = Readonly<Record<string, RoleEdit>>
const without = (edits: Edits, role: string): Edits =>
  Object.fromEntries(Object.entries(edits).filter(([id]) => id !== role))

/** What is on the page around the roles: which one is open, what was changed and not saved. */
export function useRolesPage(
  t: Translate,
  locale: Locale,
  client: RolesClient,
  projectId: string,
  store: LoadedStore<RolesData>,
): RolesPageState {
  const voice = usePageVoice()
  const { say, focusOn } = voice
  const { loaded, refresh, newest } = store
  const [place, setPlace] = useState<string | null>(null)
  const [draft, setDraft] = useState<NewRole | null>(null)
  const [inside, setInside] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [edits, setEdits] = useState<Edits>({})
  const roles = loaded.kind === 'ready' ? loaded.data.roles : null

  const onDone = useCallback<OnDone>(
    (request, done) => {
      setRenaming(false)
      const what = request.kind === 'revert' ? 'revert' : request.change.kind
      if (request.kind === 'change' && request.change.kind === 'grants') {
        const { role } = request.change
        setEdits((all) => without(all, role))
      }
      if (done === null) {
        say({ text: t('roles_unchanged'), shown: true })
        focusOn(ROLE_HEADING)
        return
      }
      // Taken away here, not by somebody else: boxes that were changed go with the role.
      if (newest()?.roles.roles.every(({ id }) => id !== done.role) === true) {
        setEdits((all) => without(all, done.role))
      }
      if (what === 'create' || what === 'copy') {
        setDraft(null)
        setPlace(done.role)
      }
      if (what === 'remove') {
        setPlace(null)
        setInside(false)
      }
      const text =
        what === 'remove' ? 'roles_removed' : what === 'revert' ? 'roles_reverted' : 'roles_saved'
      say({ text: t(text), shown: true })
      focusOn(ROLE_HEADING)
    },
    [t, say, focusOn, newest],
  )
  const changes = useRoleChange(client, projectId, { refresh, newest }, onDone)
  const { show, pending } = changes.action

  /** The next thing somebody does ends what the page said about the last one. */
  const quiet = (): void => {
    say(null)
    show(null)
  }
  const known = (role: string): Rights | null => {
    const found = roles?.roles.find(({ id }) => id === role)
    return found === undefined ? null : rightsOf(found)
  }
  const rightsOfRole = (role: string): Rights | null => {
    const now = known(role)
    const edit = edits[role]
    return roles === null || now === null || edit === undefined
      ? now
      : onTopOf(now, edit, roles.types)
  }

  return {
    voice,
    changes,
    place,
    draft,
    inside,
    renaming,
    lostEdit: roles !== null && Object.keys(edits).some((role) => known(role) === null),
    hasEdit: (role) => {
      const [now, mine] = [known(role), rightsOfRole(role)]
      return now !== null && mine !== null && !sameRights(now, mine)
    },
    rightsOfRole,
    closedHere: (open) => {
      const [before, now] =
        open === NEW ? [draft?.start, draft?.rights] : [known(open ?? ''), rightsOfRole(open ?? '')]
      const kept = now?.grants.modules ?? []
      return (before?.grants.modules ?? []).filter((id) => !kept.includes(id))
    },
    select: (next) => {
      // Going on to another role gives up the question about this one.
      if (pending) changes.cancel()
      quiet()
      setRenaming(false)
      setEdits((all) =>
        Object.fromEntries(Object.entries(all).filter(([id]) => known(id) !== null)),
      )
      setPlace(next)
      setInside(true)
    },
    backToList: () => {
      setInside(false)
      if (place !== null) focusOn(listItemId(place))
    },
    change: (role, rights) => {
      const now = known(role)
      // What is saved is what was read in the summary: until it is there, nothing changes.
      if (now === null || pending) return
      quiet()
      setEdits((all) => ({ ...all, [role]: { was: now, now: rights } }))
    },
    drop: (role) => {
      quiet()
      setEdits((all) => without(all, role))
      focusOn(ROLE_HEADING)
    },
    begin: (from) => {
      if (roles === null || pending) return
      quiet()
      setRenaming(false)
      const start =
        from === null ? emptyRights(roles) : copiedRights(roles, from, giveableOf(roles))
      const source = known(from ?? '')
      const isNarrower = source !== null && !sameRights(source, start)
      const partyKind = roles.roles.find(({ id }) => id === from)?.partyKind ?? null
      const names = { label: {}, description: {} }
      setDraft({ from, ...names, partyKind, start, isNarrower, rights: start })
      setPlace(NEW)
      setInside(true)
    },
    draftNew: (next) => {
      if (!pending) setDraft(next)
    },
    dropNew: () => {
      quiet()
      setDraft(null)
      setPlace(draft?.from ?? null)
      focusOn(ROLE_HEADING)
    },
    rename: (open) => {
      quiet()
      setRenaming(open)
      if (!open) focusOn(RENAME_BUTTON, ROLE_HEADING)
    },
    save: (role) => {
      const rights = rightsOfRole(role)
      if (roles === null || rights === null) return
      say(null)
      changes.ask({ kind: 'change', change: grantsChange(role, rights, roles) })
    },
    saveNew: (made) => {
      const { partyKind, from } = made
      if (roles === null || partyKind === null) return
      say(null)
      const first = firstLanguage(roles.languages, locale)
      const change = newRoleChange({ ...made, partyKind }, roles, first)
      const { label, description = {} } = change
      const isThere = roles.roles.some(({ id }) => id === from)
      changes.ask({
        kind: 'change',
        change,
        // What the boxes cannot say about the role it is a copy of, told all the same.
        ...(from !== null && isThere && !isPlainCopy(made, roles)
          ? { asCopy: { kind: 'copy', from, label, description } }
          : {}),
      })
    },
  }
}
