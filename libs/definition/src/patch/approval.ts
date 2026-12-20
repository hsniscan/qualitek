/**
 * Approval removal (decision 0006): a patch must not silently leave a workflow step or state that needed approval
 * without any approver. An empty or absent approver list is valid on its own ("no approval needed"), so the
 * validator accepts it; only the applier, which sees before and after, can tell that approval was taken away.
 *
 * The approver lists are read where the validator reads them (tools/validate.py check_workflows, role_access.py):
 * every workflow except `inspection_plans`; a status chain (`kind: 'status'`) has its `states` (an object state's
 * `approve_roles`; a plain-string state has none), any other workflow its `steps` (`approve_roles`). A step or
 * state is named by its patch path, e.g. `/workflows/ncr_flow/steps/open`.
 */
import { patchError } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { compareStr } from '../json/py.ts'
import { arr, entries, get, isArray, isString } from '../json/value.ts'
import type { JsonValue } from '../json/value.ts'
import { encodeSegment } from './pointer.ts'

/** Path of every workflow step / state → whether it has a non-empty approver list. */
function approvalHolders(d: JsonValue): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const [wid, wf] of entries(get(d, 'workflows'))) {
    if (wid === 'inspection_plans') continue
    const list = get(wf, 'kind') === 'status' ? 'states' : 'steps'
    for (const s of arr(get(wf, list))) {
      const id = isString(s) ? s : get(s, 'id')
      if (!isString(id)) continue
      const approvers = isString(s) ? undefined : get(s, 'approve_roles')
      const path = `/workflows/${encodeSegment(wid)}/${list}/${encodeSegment(id)}`
      out.set(path, (out.get(path) ?? false) || (isArray(approvers) && approvers.length > 0))
    }
  }
  return out
}

/** Sorted paths of the steps and states that had approvers before and still exist without any after. */
export function approvalRemovals(before: JsonValue, after: JsonValue): string[] {
  const now = approvalHolders(after)
  return [...approvalHolders(before)]
    .filter(([path, had]) => had && now.get(path) === false)
    .map(([path]) => path)
    .sort(compareStr)
}

export function approvalRemovedError(path: string): DefinitionError {
  const what = path.split('/')[3] === 'states' ? 'state' : 'step'
  return patchError(
    'patch.approval_removed',
    path,
    `${what} ${path} no longer has any role that can approve it; pass allowApprovalRemoval to allow this`,
  )
}
