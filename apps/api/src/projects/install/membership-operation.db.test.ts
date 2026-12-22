// A membership operation alone does not stop an installation from being undone (decision 0013 §11);
// any other operation still does. In a file of its own because 3d-2a changes revert.db.test.ts.
import { withClient } from '@qualitek/db/testing'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import {
  failure,
  installed,
  ownedProject,
  postRevert,
  viewProject,
  type OwnedProject,
} from '../../test-support/installs.ts'

let h: DbHarness | undefined
beforeAll(async () => {
  h = await createDbHarness()
  // Until the migration that adds `membership` to the list (3d-2a) is here; on this test file's own
  // scratch database only. Afterwards this line goes.
  await withClient(h.db.owner, (owner) =>
    owner.query('alter table operation drop constraint if exists operation_kind_check'),
  )
})
afterAll(async () => {
  await h?.close()
})
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

const addOperation = (own: OwnedProject, kind: string): Promise<unknown> =>
  withClient(harness().db.owner, (owner) =>
    owner.query(
      `insert into operation (account_id, project_id, kind, actor_id, created_by, source_ref)
       values ($1, $2, $3, $4, $4, 'project_member:' || gen_random_uuid())`,
      [own.accountId, own.projectId, kind, own.user.id],
    ),
  )

describe('an operation of the people functions', () => {
  it('leaves the undo possible, and canRevert says so', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    await addOperation(own, 'membership')
    await addOperation(own, 'membership')
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(true)
    expect((await postRevert(app, own.user, own.projectId, installId)).status).toBe(201)
  })

  it('does not hide another operation next to it', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    await addOperation(own, 'membership')
    await addOperation(own, 'edit')
    expect((await viewProject(app, own.user, own.projectId)).install?.canRevert).toBe(false)
    const res = await postRevert(app, own.user, own.projectId, installId)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_in_use'))
  })
})
