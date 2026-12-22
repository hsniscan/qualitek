-- The scope question also says which definition is current (decision 0014 §11, İş 4-4a).
--
-- What a person may do is worked out from their roles and from the definition those roles are
-- written in. Read in two statements, a role that was taken from a person and widened in between
-- would still give them the wider rights for one request. So app_project_access, which already
-- answers the roles, answers the version in the same row. has_definition stays: it says the same as
-- "current_definition_id is not null", and the server refuses a row in which the two differ.
--
-- A column cannot be added with create or replace (42P13): the function is dropped and made again,
-- with its privileges. The body is that of 0011 with the one column added at the end, under the
-- rules at the top of 0008. A server from before this file goes on working: it names the columns it
-- reads. The server that reads the new column needs this file first.
drop function app_project_access(pg_catalog.bytea, pg_catalog.uuid);

create function app_project_access(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (account_id pg_catalog.uuid, account_role pg_catalog.text,
               is_member pg_catalog.bool, role_keys pg_catalog.text[], party_id pg_catalog.uuid,
               project_status pg_catalog.text, has_definition pg_catalog.bool,
               current_definition_id pg_catalog.uuid)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null or not public.app_can_see_project(v_user, p_project_id) then
    return;
  end if;
  -- In the join and not in the where clause: a former owner who is still a member of the project
  -- gets the row, without an account role.
  return query
  select p.account_id, m.account_role, pm.id is not null,
         coalesce(pm.role_keys, '{}'::pg_catalog.text[]), pm.party_id, p.status,
         p.current_definition_id is not null, p.current_definition_id
    from public.project as p
    left join public.account_member as m
           on m.account_id = p.account_id and m.user_id = v_user and m.active
    left join public.project_member as pm
           on pm.project_id = p.id and pm.account_id = p.account_id
          and pm.user_id = v_user and pm.active
   where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_access(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_access(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;
