// What a change of a table does before the project scope opens (as roles/before-scope.ts): whether the
// person of the session is the one the page asks for, their request limit, then the shape of the column.
// All of it needs nothing but what is in memory.
import {
  parseColumnName,
  parseGroupField,
  parseNewColumn,
  parseNewColumns,
  type NewColumn,
  type WithoutPlace,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { RateLimiter } from '../../packages/rate-limit.ts'
import type { OneType } from '../../records/record-params.ts'
import { samePerson } from '../../records/same-person.ts'
import type { BeforeScope } from '../project-route.ts'
import type {
  AddInput,
  AddManyInput,
  ArchiveInput,
  ArchiveManyInput,
  Asking,
  CardLayoutInput,
  GroupParams,
  LayoutInput,
  OptionsInput,
  PlacesInput,
  RenameInput,
  RestoreInput,
  TableRevertInput,
} from './input.ts'
import { failureReply, refusalReply } from './outcomes.ts'

export interface Entered {
  /** For the database functions, which find the user from it themselves. */
  readonly tokenHash: Buffer
  readonly startedAt: number
}
export interface EnteredColumn extends Entered {
  readonly column: NewColumn
}

export interface EnteredColumns extends Entered {
  readonly columns: readonly WithoutPlace[]
}

export interface EnteredGroupField extends Entered {
  readonly column: WithoutPlace
}

export interface EnteredName extends Entered {
  readonly label: string
}

export interface EnteredReturn extends Entered {
  /** Another name than the one it had. */
  readonly label?: string
}

export interface EnterDeps {
  readonly limiter: RateLimiter
  readonly logger: Logger
}
interface Table {
  readonly viewId: string
}

/** Of those that only read; none is counted. */
export const beforeReading = <P extends Asking>({
  userId,
  params,
}: Parameters<BeforeScope<undefined, undefined, P>>[0]): ReturnType<
  BeforeScope<undefined, undefined, P>
> => samePerson({ userId, input: { person: params?.person } })

/** None says anything about the project. What somebody else's page sends is not counted for this person. */
const enter =
  <I extends Asking, P = Table>({ limiter, logger }: EnterDeps): BeforeScope<I, Entered, P> =>
  async ({ tokenHash, userId, input }) => {
    const asked = await samePerson({ userId, input })
    if (!asked.ok) return asked
    const decision = limiter.take(userId)
    if (decision.ok) {
      return { ok: true, value: { tokenHash, startedAt: performance.now() } }
    }
    logger.warn('table change rate limited', { userId })
    const { retryAfterSeconds } = decision
    return {
      ok: false,
      reply: { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds },
    }
  }

export const beforeTableRevert = (deps: EnterDeps): BeforeScope<TableRevertInput, Entered, Table> =>
  enter(deps)

/** Names are not looked at here, as those of a column are: the engine does that with everything else on the card. */
export const beforeCardLayout = (deps: EnterDeps): BeforeScope<CardLayoutInput, Entered, OneType> =>
  enter(deps)

export const beforeCardRevert = (
  deps: EnterDeps,
): BeforeScope<TableRevertInput, Entered, OneType> => enter(deps)

export const beforeLayout = (deps: EnterDeps): BeforeScope<LayoutInput, Entered, Table> =>
  enter(deps)

/** The names are looked at by the engine, with everything else that is asked of the list. */
export const beforeOptions = (deps: EnterDeps): BeforeScope<OptionsInput, Entered, Table> =>
  enter(deps)

/** The same of the names of places. */
export const beforePlaces = (deps: EnterDeps): BeforeScope<PlacesInput, Entered, Table> =>
  enter(deps)

export const beforeAdd =
  (deps: EnterDeps): BeforeScope<AddInput, EnteredColumn, Table> =>
  async (ctx) => {
    const entered = await enter<AddInput>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseNewColumn(ctx.input.column)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed) }
    return { ok: true, value: { ...entered.value, column: parsed.column } }
  }

export const beforeAddMany =
  (deps: EnterDeps): BeforeScope<AddManyInput, EnteredColumns, Table> =>
  async (ctx) => {
    const entered = await enter<AddManyInput>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseNewColumns(ctx.input.columns)
    if (parsed.ok) return { ok: true, value: { ...entered.value, columns: parsed.columns } }
    if (parsed.code !== 'columns_refused') return { ok: false, reply: refusalReply(parsed) }
    const details = { columns: parsed.columns }
    return { ok: false, reply: failureReply('columns_refused', { details }) }
  }
export const beforeArchiveMany = (deps: EnterDeps): BeforeScope<ArchiveManyInput, Entered, Table> =>
  enter(deps)

export const beforeGroupField =
  (deps: EnterDeps): BeforeScope<AddInput, EnteredGroupField, GroupParams> =>
  async (ctx) => {
    const entered = await enter<AddInput, GroupParams>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseGroupField(ctx.input.column)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed) }
    return { ok: true, value: { ...entered.value, column: parsed.column } }
  }

export const beforeRename =
  (deps: EnterDeps): BeforeScope<RenameInput, EnteredName, Table> =>
  async (ctx) => {
    const entered = await enter<RenameInput>(deps)(ctx)
    if (!entered.ok) return entered
    const parsed = parseColumnName(ctx.input.label)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed) }
    return { ok: true, value: { ...entered.value, label: parsed.label } }
  }

export const beforeArchive = (deps: EnterDeps): BeforeScope<ArchiveInput, Entered, Table> =>
  enter(deps)

export const beforeRestore =
  (deps: EnterDeps): BeforeScope<RestoreInput, EnteredReturn, Table> =>
  async (ctx) => {
    const entered = await enter<RestoreInput>(deps)(ctx)
    const { label } = ctx.input
    if (!entered.ok || label === undefined) return entered
    const parsed = parseColumnName(label)
    if (!parsed.ok) return { ok: false, reply: refusalReply(parsed) }
    return { ok: true, value: { ...entered.value, label: parsed.label } }
  }
