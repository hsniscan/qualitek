/**
 * Filling a demo project with the sample (decision 0026 §5): the packages, the parties, the records in parts, each a
 * transaction of its own that goes through the function everybody writes with, in the name of the person who asked. The
 * ids of a step follow from the project, so a request that is repeated passes over what is done and writes the rest.
 *
 * No step trusts whoever called it: `runStep` asks the project itself, under its lock and before anything is written,
 * whether it is a demo project of this very sample that is not ready yet. Whatever goes wrong before, an ordinary
 * project never gets a row from here.
 */
import { canonicalPackageSet } from '@qualitek/definition'
import { recordWriter, writeRecords } from '@qualitek/engine'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import type { Logger } from '../logger.ts'
import type { PackagesDeps } from '../packages/setup.ts'
import { addParty } from '../people/project-people-sql.ts'
import type { AccessReader } from '../projects/access/access-reader.ts'
import type { ChangeSlots } from '../projects/change-slots.ts'
import { askGate } from '../projects/access/gate.ts'
import { installHandler } from '../projects/install/install-handler.ts'
import { lockProject } from '../projects/install/install-sql.ts'
import { isOk, replyForbidden, type ProjectErrorReply } from '../projects/project-reply.ts'
import type { ProjectStore } from '../projects/project-store.ts'
import type { ScopeRunner } from '../projects/route-spec.ts'
import { idInProject, sampleRecords, type ReadyRecord, type Sample } from './sample.ts'

/** Records of one transaction: the others in the project wait for no more than one of them. */
export const CHUNK = 400

export interface FillDeps {
  readonly store: ProjectStore
  readonly runScope: ScopeRunner
  readonly reader: AccessReader
  readonly packages: PackagesDeps
  readonly logger: Logger
  /** The places of whatever writes many records (decision 0018 §4). */
  readonly allBatches: ChangeSlots
}

/** Which project is filled, with what and by whom. */
export interface Filling {
  readonly tokenHash: Buffer
  readonly userId: string
  readonly sample: Sample
  readonly project: {
    readonly id: string
    readonly accountId: string
    readonly timezone: string
    readonly createdAt: Date
  }
}

/** Ends the filling and rolls back the step it is thrown in. */
class FillStopped extends Error {
  override readonly name = 'FillStopped'
  readonly reply: ProjectErrorReply
  constructor(reply: ProjectErrorReply) {
    super('the filling of a demo project stopped')
    this.reply = reply
  }
}

const conflict = (code: string): ProjectErrorReply => ({ ok: false, status: 409, code })
/** Somebody else started the demo project again, or deleted it: as when its id is sent once more. */
const GONE = conflict('conflict')
/** The server has another version of the sample by now, or somebody changed a party: only starting again fills this project. */
const SAMPLE_CHANGED = conflict('demo_sample_changed')

/** What is no fault of the server; anything else is one and goes to the log. */
const ANSWERS: Readonly<Record<string, ProjectErrorReply>> = {
  not_authenticated: { ok: false, status: 401, code: 'not_authenticated' },
  forbidden: replyForbidden,
  account_inactive: conflict('account_inactive'),
  not_found: GONE,
}

export type Stop = (code: string, more?: Readonly<Record<string, unknown>>) => FillStopped

const stopIn =
  (logger: Logger, { userId, project }: Filling, step: string): Stop =>
  (code, more = {}) => {
    const answer = ANSWERS[code]
    if (answer !== undefined) return new FillStopped(answer)
    const ids = { userId, projectId: project.id }
    logger.error('demo project not filled', { ...ids, step, code, ...more })
    return new FillStopped({ ok: false, status: 500, code: 'internal_error' })
  }

type Committed = () => void

export interface FillStep {
  readonly name: string
  /** One that writes records has the project locked by its scope; the others lock it as their functions do. */
  readonly records: boolean
  /** What it gives back is called once the transaction has committed. */
  readonly write: (tx: ScopedDb, scope: ProjectScope, stop: Stop) => Promise<Committed | undefined>
}

const done = undefined

function installStep({ packages, store, logger }: FillDeps, filling: Filling): FillStep {
  const { sample, project, tokenHash } = filling
  const ids = canonicalPackageSet(sample.packages, packages.catalog.order)
  const install = installHandler({ store, packages, logger })
  return {
    name: 'install',
    records: false,
    write: async (tx, scope, stop) => {
      const set = packages.installs.resolve(ids)
      if (set.kind !== 'ready') throw stop('install_rejected')
      const input = { id: idInProject(project.id, '$install'), packages: ids }
      // the name of the account is for an answer nobody reads here
      const before = { tokenHash, accountName: '', startedAt: performance.now(), entry: set.entry }
      const reply = await install(tx, scope, input, before)
      if (!isOk(reply)) throw stop(reply.code)
      return reply.committed
    },
  }
}

const partiesStep = (
  { sample, project, tokenHash }: Filling,
  ids: ReadonlyMap<string, string>,
): FillStep => ({
  name: 'parties',
  records: false,
  write: async (tx, _scope, stop) => {
    const caller = { tokenHash, projectId: project.id }
    for (const { name, kind } of sample.parties) {
      const added = await addParty(tx, caller, { id: ids.get(name) ?? '', name, kind })
      if (added.ok) continue
      if (added.outcome === 'conflict' || added.outcome === 'name_taken')
        throw new FillStopped(SAMPLE_CHANGED)
      throw stop(added.outcome)
    }
    return done
  },
})

const recordsStep = (
  { reader }: FillDeps,
  { project, tokenHash, userId }: Filling,
  part: number,
  rows: readonly ReadyRecord[],
): FillStep => ({
  name: `records ${String(part)}`,
  records: true,
  write: async (tx, scope, stop) => {
    const request = { tx, scope, tokenHash, input: undefined, params: undefined, writes: true }
    const asked = await askGate({ kind: 'records' }, { ...request, reader })
    if (!isOk(asked)) throw stop(asked.reply.code)
    const { access } = asked.found as { readonly access: Parameters<AccessReader['models']>[0] }
    const requestId = idInProject(project.id, `$records ${String(part)}`)
    const writer = recordWriter(scope, { access, models: reader.models(access) })
    const wrote = await writeRecords(tx, writer, { requestId, person: userId, rows })
    if (wrote.outcome !== 'written' && wrote.outcome !== 'replayed') throw stop(wrote.outcome)
    // one record that is missing is a broken sample: nothing of this part stays
    if (wrote.outcome === 'replayed') {
      if (wrote.notWritten.length > 0)
        throw stop('records_missing', { count: wrote.notWritten.length })
      return done
    }
    const [wrong] = wrote.refused
    if (wrong !== undefined) {
      const first = { id: wrong.id, code: wrong.code, fields: wrong.fields }
      throw stop('records_refused', { count: wrote.refused.length, first })
    }
    return done
  },
})

/** All that is written, in its order. */
export function fillSteps(deps: FillDeps, filling: Filling): readonly FillStep[] {
  const { sample, project } = filling
  const { id, createdAt: openedAt, timezone: timeZone } = project
  const parties = new Map(
    sample.parties.map(({ name }) => [name, idInProject(id, `$party ${name}`)]),
  )
  const records = sampleRecords(sample, { id, openedAt, timeZone, parties })
  const parts = Array.from({ length: Math.ceil(records.length / CHUNK) }, (_, part) =>
    recordsStep(deps, filling, part, records.slice(part * CHUNK, (part + 1) * CHUNK)),
  )
  return [installStep(deps, filling), partiesStep(filling, parties), ...parts]
}

/** Whether the step may write: 'ready' when somebody filled the project already. Throws for any other project. */
async function askProject(tx: ScopedDb, { project, sample }: Filling, stop: Stop): Promise<State> {
  const row = await tx
    .selectFrom('project')
    .select(['demo_sample', 'demo_ready_at'])
    .where('id', '=', project.id)
    .executeTakeFirst()
  if (row === undefined) throw stop('not_found')
  if (row.demo_sample === null) throw stop('not_a_demo_project')
  if (row.demo_ready_at !== null) return 'ready'
  if (row.demo_sample !== sample.mark) throw new FillStopped(SAMPLE_CHANGED)
  return 'open'
}
type State = 'ready' | 'open'

interface Ran {
  readonly state: State
  readonly committed?: Committed | undefined
}

/**
 * One transaction. The mark is read under a lock that also keeps the project from being made ready meanwhile. A part of
 * the records has a place of those that write many while it lasts, asked for before the connection.
 */
export async function runStep(deps: FillDeps, filling: Filling, step: FillStep): Promise<State> {
  const { tokenHash, userId, project } = filling
  const stop = stopIn(deps.logger, filling, step.name)
  const lock = step.records ? ({ projectLock: 'share' } as const) : {}
  const request = { tokenHash, userId, projectId: project.id, mode: 'write', ...lock } as const
  const inScope = (): Promise<{ readonly value: Ran } | null> =>
    deps.runScope(request, async (tx, scope) => {
      if (!step.records) {
        const locked = await lockProject(tx, tokenHash, project.id)
        if (!locked.locked) throw stop(locked.outcome)
      }
      const state = await askProject(tx, filling, stop)
      if (state === 'ready') return { state }
      return { state, committed: await step.write(tx, scope, stop) }
    })
  const ran = await (step.records
    ? deps.allBatches.run({ key: userId, person: userId }, inScope)
    : inScope())
  if (ran === null) throw stop('not_found')
  ran.value.committed?.()
  return ran.value.state
}

/** Writes what is missing and marks the project as ready; null, or why it stopped. */
export async function fillDemo(
  deps: FillDeps,
  filling: Filling,
): Promise<ProjectErrorReply | null> {
  const { tokenHash, project } = filling
  try {
    for (const step of fillSteps(deps, filling))
      if ((await runStep(deps, filling, step)) === 'ready') return null
    // outside every scope: it locks the account first (0037)
    const args = { tokenHash, accountId: project.accountId, projectId: project.id }
    const outcome = await deps.store.markDemoReady(args)
    if (outcome !== 'ready') throw stopIn(deps.logger, filling, 'ready')(outcome)
    return null
  } catch (error) {
    if (error instanceof FillStopped) return error.reply
    throw error
  }
}
