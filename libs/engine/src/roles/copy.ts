/**
 * Copying a role (decision 0014 §13): its rights, its place in the lists of who writes a field, who changes a value that
 * is there and who can be chosen in a person field. Its duties in workflows stay with it. What the person cannot give is left out of the copy.
 */
import { setIn } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { AccessPerson } from '../access/index.ts'
import type { CopyRole } from './change.ts'
import { addToList, setRole, written } from './edit.ts'
import { dropMissing } from './narrow.ts'
import { giveableRights } from './permission.ts'
import { rightSet, rightsWithout, roleVersion } from './rights.ts'
import type { Right, Rights, RoleVersion } from './rights.ts'
import type { RoleListKind } from './role-lists.ts'

const COPIED: readonly RoleListKind[] = ['edit', 'replace', 'person']
/**
 * Each round leaves out what the last one brought to light. Three are common; what is left after the last one is
 * refused like every other right the person does not have.
 */
const ROUNDS = 10

export interface Copied {
  readonly definition: JsonObject
  /** What the source gives in the same places and the copy does not. */
  readonly dropped: readonly Right[]
}

/** The definition with the role and in the lists the person can put it in; `giveable` null: in all. */
function put(
  before: RoleVersion,
  { from, id, role }: { from: string; id: string; role: JsonObject },
  giveable: Rights | null,
): JsonObject {
  const lists = before.places.filter(({ kind, at, roles }) => {
    if (!COPIED.includes(kind) || !roles.includes(from)) return false
    const right = { kind: 'list', list: kind, at } as const
    return giveable === null || rightsWithout(rightSet([right]), giveable).length === 0
  })
  const next = setRole(before.definition, id, role)
  return lists.reduce((d, place) => addToList(d, place, id), next)
}

/** The copy of a role that is there, under the id, for this person. */
export function copyRole(
  before: RoleVersion,
  { id, change, person }: { id: string; change: CopyRole; person: AccessPerson },
): Copied {
  const { from, label } = change
  const description = written(change.description)
  const source = before.rightsOf(from).role as JsonObject
  // it belongs to no package, and what the source is described as may be a duty it does not get
  const bare = ['package', 'description'].reduce((r, key) => setIn(r, [key], undefined), source)
  const named = setIn(bare, ['label'], label)
  let role = description === undefined ? named : setIn(named, ['description'], description)
  const full = put(before, { from, id, role }, null)
  const giveable = giveableRights(before, person)
  if (giveable === null) return { definition: full, dropped: [] }
  const wanted = roleVersion(full).rightsOf(id).rights
  let version = roleVersion(put(before, { from, id, role }, giveable))
  for (let round = 0; round < ROUNDS; round++) {
    const missing = rightsWithout(version.rightsOf(id).rights, giveable)
    if (missing.length === 0) break
    role = dropMissing(role, missing, { version, id })
    version = roleVersion(put(before, { from, id, role }, giveable))
  }
  const dropped = rightsWithout(wanted, version.rightsOf(id).rights)
  return { definition: version.definition, dropped }
}
