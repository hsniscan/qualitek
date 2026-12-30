/**
 * Writes the sample of packages/_samples/ into a project (decisions 0026 §5 and 0019, "Görünen sonuç öne alınır"), with
 * the functions the server writes with: the person's session, the turn of the project, the rights, the history. Nothing
 * here writes a record by SQL. The owner of the database is asked only for what has no function: which project and
 * person it is about, and a session of an hour in the name of that person, which ends with the work.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { runInProjectScope, sql } from '../../db/src/query.ts'
import type { Database, Kysely } from '../../db/src/query.ts'
import {
  compileAccess,
  compileRecords,
  writeRecords,
  effectiveAccess,
  IdTakenError,
  recordWriter,
} from '../../libs/engine/src/index.ts'
import type { Access, CompiledRecords, Wrote, RecordModel } from '../../libs/engine/src/index.ts'
import type { JsonObject } from '../../libs/definition/src/index.ts'
import { sampleRecords } from '../../apps/api/src/demo/sample.ts'
import type { ReadyRecord, Sample } from '../../apps/api/src/demo/sample.ts'
import { DemoRefused } from './options.ts'
import type { DemoOptions } from './options.ts'

/** What the owner of the database does here; a pg client. */
export interface Owner {
  readonly query: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>
}

type Values = ReadyRecord['values']
/** Records of one request: far below what one may carry, so that the others in the project wait for no more. */
const CHUNK = 400

interface Project {
  readonly id: string
  readonly account_id: string
  readonly document: JsonObject
  readonly name: string
  readonly account: string
  readonly created_at: Date
  readonly timezone: string
}

async function findProject(owner: Owner, code: string): Promise<Project> {
  const { rows } = await owner.query(
    `select p.id, p.account_id, p.name, p.created_at, p.timezone, a.name as account, v.document
       from project p join account a on a.id = p.account_id
                      join definition_version v on v.id = p.current_definition_id
      where (p.code = upper($1) or p.id::text = lower($1)) and p.status = 'active'`,
    [code],
  )
  const [project, ...more] = rows as Project[]
  if (project === undefined)
    throw new DemoRefused(
      `"${code}" kodlu, paketleri kurulmuş bir proje yok / no installed project with this code`,
    )
  if (more.length > 0)
    throw new DemoRefused(
      `"${code}" kodu birden çok projede var, kodun yerine projenin kimliğini yazın / write the id of the project`,
    )
  return project
}

interface Member {
  readonly user_id: string
  readonly role_keys: readonly string[]
  readonly party_id: string | null
}

/** Somebody of the project whose roles open every type of the log. */
async function findWriter(
  owner: Owner,
  { id }: Project,
  mayOpen: (member: Member) => boolean,
): Promise<Member> {
  const { rows } = await owner.query(
    'select user_id, role_keys, party_id from project_member where project_id = $1 and active order by created_at',
    [id],
  )
  const found = (rows as Member[]).find(mayOpen)
  if (found === undefined)
    throw new DemoRefused(
      'Projede bu kayıtların hepsini açabilen bir üye yok (proje yöneticisi rolü yeter) / nobody may open these records',
    )
  return found
}

type Rights = (member: Member) => Access
const opensAll =
  (rights: Rights, types: readonly string[]) =>
  (member: Member): boolean =>
    types.every(
      (type) =>
        rights(member)
          .record(type, 'create')
          ?.permits.some(({ reach }) => reach === 'all') === true,
    )

/** The parties of the sample, name -> id; those that are there from before are used again. */
async function addParties(
  db: Kysely<Database>,
  owner: Owner,
  { id: projectId }: Project,
  { token, parties }: { readonly token: Buffer; readonly parties: Sample['parties'] },
): Promise<ReadonlyMap<string, string>> {
  const party = async (name: string, kind: string): Promise<string> => {
    const there = await owner.query('select id from party where project_id = $1 and name = $2', [
      projectId,
      name,
    ])
    const [known] = there.rows as { id: string }[]
    if (known !== undefined) return known.id
    const id = randomUUID()
    const { rows } = await sql<{ outcome: string }>`
      select outcome from public.app_party_add(${token}, ${projectId}::uuid, ${id}::uuid, ${name}, ${kind})`.execute(
      db,
    )
    const outcome = rows[0]?.outcome
    if (outcome !== 'created') throw new DemoRefused(`Taraf eklenemedi / party: ${String(outcome)}`)
    return id
  }
  const ids = new Map<string, string>()
  for (const { name, kind } of parties) ids.set(name, await party(name, kind))
  return ids
}

/**
 * The values the version of the project has a place for and the person may write: an older package has fewer fields, or
 * keeps one for another role.
 */
export function fitted(
  model: RecordModel,
  mayWrite: (path: string) => boolean,
  values: Values,
): Values {
  const fits = ([name, value]: [string, unknown]): [string, unknown][] => {
    const field = model.fields.get(name)
    if (field === undefined || field.type === 'closed') return []
    if (field.type !== 'group' && !mayWrite(field.path)) return []
    if (field.type === 'group') {
      const items = Object.entries(value as Record<string, Values>).flatMap(([item, parts]) => {
        const own = field.items.get(item)?.fields
        const kept = Object.entries(parts).filter(([part]) => {
          const path = own?.get(part)?.path
          return path !== undefined && mayWrite(path)
        })
        return kept.length === 0 ? [] : [[item, Object.fromEntries(kept)]]
      })
      return [[name, Object.fromEntries(items)]]
    }
    // the places of a link came with a later version of the package
    if (field.type === 'link' && field.many && !field.slots) {
      const ids = (value as { readonly set: readonly { readonly id: string }[] }).set
      return [[name, { replace: [...new Set(ids.map(({ id }) => id))].map((id) => ({ id })) }]]
    }
    if (field.type === 'choice') {
      const all = Array.isArray(value) ? value : [value]
      return all.every((one) => field.options.get(String(one)) === true) ? [[name, value]] : []
    }
    return [[name, value]]
  }
  return Object.fromEntries(Object.entries(values).flatMap(fits))
}

/** The project with its company account: a code alone may be of somebody else's. */
const titleOf = ({ name, account }: Project): string =>
  `Firma hesabı / company account: "${account}", proje / project: "${name}"`

export interface Filled {
  readonly project: string
  /** Type -> how many were written. */
  readonly written: Readonly<Record<string, number>>
}

interface Work {
  readonly db: Kysely<Database>
  readonly project: Project
  readonly models: CompiledRecords
  readonly rights: Rights
  readonly member: Member
  readonly token: Buffer
}

/** The ids of the records follow from the project, so those of a run that was cut off are in the way of the next. */
export async function opened(
  work: Promise<{ readonly value: Wrote } | null>,
): Promise<Wrote | undefined> {
  try {
    return (await work)?.value
  } catch (error) {
    if (!(error instanceof IdTakenError)) throw error
    throw new DemoRefused(
      'Örnek verinin bir bölümü bu projede zaten var: önceki çalıştırma yarıda kalmış. Kayıtlar silinmediği için kalanı ' +
        'eklenemez; yeni bir proje açıp onu doldurun / part of the sample is there from a run that was cut off: use a new project',
    )
  }
}

async function writeAll(
  { db, project, models, rights, member, token }: Work,
  type: string,
  records: readonly ReadyRecord[],
): Promise<number> {
  const userId = member.user_id
  const model = models.types.get(type)
  if (model === undefined) throw new DemoRefused(`Projede "${type}" türü yok / no such type`)
  const permits = rights(member).record(type, 'create')?.permits ?? []
  const mayWrite = (path: string): boolean => permits.some(({ writable }) => writable.has(path))
  const rows = records.map(({ id, values }) => ({
    ...{ type, id, values: fitted(model, mayWrite, values) },
  }))
  let written = 0
  for (let from = 0; from < rows.length; from += CHUNK) {
    const request = {
      requestId: randomUUID(),
      person: userId,
      rows: rows.slice(from, from + CHUNK),
    }
    const created = await opened(
      runInProjectScope(
        db,
        {
          ...{ tokenHash: token, userId, projectId: project.id },
          ...({ mode: 'write', projectLock: 'share' } as const),
        },
        (tx, scope) => {
          const access = rights({
            user_id: userId,
            role_keys: scope.roleKeys,
            party_id: scope.partyId,
          })
          return writeRecords(tx, recordWriter(scope, { access, models }), request)
        },
      ),
    )
    if (created?.outcome !== 'written')
      throw new DemoRefused(`Yazılamadı / not written: ${created?.outcome ?? 'no access'}`)
    const [wrong] = created.refused
    if (wrong !== undefined)
      throw new DemoRefused(
        `${type}: ${String(created.refused.length)} kayıt reddedildi / refused: ${wrong.code} ${JSON.stringify(wrong.fields)}`,
      )
    written += created.written.length
  }
  return written
}

/** Refuses a project that has welds, and one that was not confirmed; then it says which one it is. */
export async function fillWithDemo(
  owner: Owner,
  db: Kysely<Database>,
  { code, confirmed }: DemoOptions,
  sample: Sample,
): Promise<Filled> {
  const project = await findProject(owner, code)
  const compiled = compileAccess(project.document)
  const models = compileRecords(project.document)
  const rights: Rights = ({ role_keys: roleKeys, party_id: partyId }) =>
    effectiveAccess(compiled, {
      accountOwner: false,
      isMember: true,
      roleKeys,
      partyId,
      people: null,
    })
  const { rows: welds } = await owner.query(
    `select 1 from record where project_id = $1 and type = 'weld' limit 1`,
    [project.id],
  )
  if (welds.length > 0)
    throw new DemoRefused('Projede kaynak kaydı var, örnek veri eklenmedi / the project has welds')
  const types = [...new Set(sample.records.map(({ type }) => type))]
  const member = await findWriter(owner, project, opensAll(rights, types))
  if (!confirmed)
    throw new DemoRefused(
      `${titleOf(project)}\nBu projeye silinemeyen 3.000'den çok uydurma kayıt yazılacak. Doğru projeyse komutun sonuna --yes ekleyin / add --yes to write`,
    )
  const token = randomBytes(32)
  await owner.query(
    `insert into app_session (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 hour')`,
    [member.user_id, token],
  )
  try {
    const parties = await addParties(db, owner, project, { token, parties: sample.parties })
    const work = { db, project, models, rights, member, token }
    const written: Record<string, number> = {}
    const { id, created_at: openedAt, timezone: timeZone } = project
    const records = sampleRecords(sample, { id, openedAt, timeZone, parties })
    for (const type of types)
      written[type] = await writeAll(
        work,
        type,
        records.filter((record) => record.type === type),
      )
    return { project: titleOf(project), written }
  } finally {
    await owner.query('update app_session set revoked_at = now() where token_hash = $1', [token])
  }
}
