-- The current definition of a project is written by a function only (decision 0014 §14, İş 4-5a).
--
-- Who may do what in a project is read from its current definition. Until now the application role
-- could point project.current_definition_id at any version it had added, so a faulty handler could
-- put a definition in force that gives a role more rights. This file takes that privilege back and
-- adds the one function that installs a definition or empties it again. The privilege goes away with
-- this migration: a server from before it can no longer install packages or undo an installation, so
-- the migration and the server that calls the function are released together.
--
-- The function follows the rules at the top of 0008 and 0009: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, QK010 for an invalid argument and QK012 outside
-- READ COMMITTED (raised by app_project_install_owner), and every query names the project, because
-- the owner bypasses row level security. No package and no role is named here (rule 1).

revoke update (current_definition_id) on project from qualitek_app_access;

-- Puts the definition of an installation in force, or empties it when the installation is undone.
-- Only for an active owner of the active account (app_project_install_owner: the two passes and the
-- two locks), and only on the strength of the patch that says so, which must be of this project and
-- decided by the caller in this transaction (decided_at = now()). Then, in an active project:
--
--   installing: the project has no current definition, the patch is applied and has no base version,
--               its result is a package_install version of the project without a parent, no patch
--               undoes it yet (undone once, it could never be undone again), and no membership,
--               active or not, carries a role. Roles left over from an earlier definition would gain
--               the rights the new one gives a role of the same name.
--   undoing:    the patch is reverted, has no result version (so the trigger of 0009 made sure it
--               undoes an installation), and its base is the current definition.
--
-- 'activated' or 'emptied' when done; otherwise nothing changes and the answer is 'invalid_install'
-- or 'invalid_revert'. Which of the two follows from the form of the patch; for a patch of neither
-- form, or none in this project, from what the project could take now: an installation when it has
-- no definition, an undo when it has one. A patch of another project answers like a missing one.
--
-- It gives and takes no role: app_project_install_roles and app_project_uninstall_roles come after
-- it in the same transaction. Any other change of the definition is refused here.
create function app_install_set_definition(p_token_hash pg_catalog.bytea,
                                           p_project_id pg_catalog.uuid,
                                           p_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_project_status pg_catalog.text;
  v_current pg_catalog.uuid;
  v_base pg_catalog.uuid;
  v_result pg_catalog.uuid;
  v_patch_status pg_catalog.text;
  v_own pg_catalog.bool;
  v_installing pg_catalog.bool;
begin
  if p_patch_id is null then
    raise exception 'app: invalid argument p_patch_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id into v_outcome, v_user
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome;
    return;
  end if;

  select p.status, p.current_definition_id into v_project_status, v_current
    from public.project as p where p.id = p_project_id;
  select dp.base_version_id, dp.result_version_id, dp.status,
         dp.decided_by is not distinct from v_user
           and dp.decided_at is not distinct from pg_catalog.now()
    into v_base, v_result, v_patch_status, v_own
    from public.definition_patch as dp
   where dp.id = p_patch_id and dp.project_id = p_project_id;
  -- Without such a patch all four are null, and v_own is not true.
  v_installing := case when v_own is not null and v_base is null then true
                       when v_result is null and v_patch_status = 'reverted' then false
                       else v_current is null end;

  if v_installing then
    if v_own is not true or v_project_status <> 'active' or v_current is not null
       or v_base is not null or v_patch_status <> 'applied'
       or not exists (select 1 from public.definition_version as v
                       where v.id = v_result
                         and v.project_id = p_project_id
                         and v.source = 'package_install'
                         and v.parent_id is null)
       or exists (select 1 from public.definition_patch as r
                   where r.reverts_patch_id = p_patch_id and r.project_id = p_project_id)
       or exists (select 1 from public.project_member as pm
                   where pm.project_id = p_project_id
                     and pg_catalog.cardinality(pm.role_keys) > 0) then
      return query select 'invalid_install'::pg_catalog.text;
      return;
    end if;
    update public.project as p set current_definition_id = v_result where p.id = p_project_id;
    return query select 'activated'::pg_catalog.text;
    return;
  end if;

  if v_own is not true or v_project_status <> 'active'
     or v_result is not null or v_patch_status <> 'reverted'
     or v_base is distinct from v_current then
    return query select 'invalid_revert'::pg_catalog.text;
    return;
  end if;
  update public.project as p set current_definition_id = null where p.id = p_project_id;
  return query select 'emptied'::pg_catalog.text;
end
$fn$;

revoke all on function app_install_set_definition(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_install_set_definition(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;
