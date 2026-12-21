-- Package installation and its undoing (decision 0012 §5, §6; İş 3c).
--
-- Installing packages writes the project's first definition as one patch with no base version;
-- undoing it empties project.current_definition_id and writes a revert patch with no result
-- version. This file lets definition_patch hold exactly those two shapes, adds the three functions
-- that lock the rows and assign or clear roles, and the indexes the undo check reads.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the
-- argument, and they raise QK012 outside READ COMMITTED (the check under the lock would read the
-- snapshot taken before it). They run as the owner, who bypasses row level security, so every
-- query filters by the project and by the user found from the session token hash. No package and
-- no role is named here (rule 1): roles are found by their fields in the stored definition.

-- 1. definition_patch: the two new shapes.

alter table definition_patch alter column base_version_id drop not null;

-- A patch without a base version is an installation: applied, and not the revert of anything.
alter table definition_patch add constraint definition_patch_install_base
  check (base_version_id is not null or (status = 'applied' and reverts_patch_id is null));

-- applied wrote a new version; proposed and rejected wrote none; reverted wrote one unless it
-- undoes an installation (which one it may be is checked by the trigger below).
alter table definition_patch drop constraint definition_patch_result_status;
alter table definition_patch add constraint definition_patch_result_status
  check (case status
           when 'applied' then result_version_id is not null
           when 'reverted' then true
           else result_version_id is null
         end);

-- Narrows both shapes to an installation and the undoing of one. QK013 when a row breaks the rule
-- (db/migrations/README.md). Both carry the start time of the transaction that writes them, so the
-- role functions below can tell a patch of their own transaction by decided_at = now(): a
-- transaction can no longer choose the time and copy another one's. Two transactions may still
-- happen to have the same now() (started in the same microsecond, or sent in one message); that
-- gives nobody a right, because the functions work only for an owner of the account who also
-- decided the patch.
--
-- Reads with the rights of the inserting role and never relies on row level security: every read
-- names the row's own project. On INSERT only: the application cannot update base_version_id, patch
-- or reverts_patch_id (0002), and a decided row is frozen.
create function definition_patch_install_rules() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.base_version_id is null
     and not exists (select 1 from public.definition_version as v
                      where v.id = new.result_version_id
                        and v.project_id = new.project_id
                        and v.source = 'package_install'
                        and v.parent_id is null) then
    raise exception 'definition_patch %: a patch without a base version must result in a package_install version without a parent, in the same project', new.id
      using errcode = 'QK013';
  end if;

  if new.status = 'reverted' and new.result_version_id is null
     and (new.patch is distinct from '{"ops": []}'::pg_catalog.jsonb
          or not exists (select 1 from public.definition_patch as p
                          where p.id = new.reverts_patch_id
                            and p.project_id = new.project_id
                            and p.base_version_id is null
                            and p.status = 'applied'
                            and p.result_version_id = new.base_version_id)) then
    raise exception 'definition_patch %: a revert without a result version must undo an installation of the same project, from the version it wrote, with an empty patch', new.id
      using errcode = 'QK013';
  end if;

  if (new.base_version_id is null
      or (new.status = 'reverted' and new.result_version_id is null))
     and new.decided_at is distinct from pg_catalog.now() then
    raise exception 'definition_patch %: an installation and its undoing are decided in the transaction that writes them (decided_at = now())', new.id
      using errcode = 'QK013';
  end if;

  return new;
end
$fn$;

revoke all on function definition_patch_install_rules() from public;

create trigger definition_patch_install_rules
  before insert on definition_patch
  for each row execute function definition_patch_install_rules();
alter table definition_patch enable always trigger definition_patch_install_rules;

-- 2. Indexes on project_id for the tables the undo check reads and that had none.

create index invitation_project_idx on invitation (project_id);
create index definition_patch_project_idx on definition_patch (project_id);
create index operation_project_idx on operation (project_id);

-- 3. The functions.

-- The check and the locks the three functions share; not callable by the application. outcome is
-- 'owner' when the session's user owns the project's active account, with the user and the account;
-- otherwise the answer to give, alone. "No such project", "account not active" and "not a member
-- of the account" are one answer: 'not_found' (a project membership does not count here).
--
-- Twice, as in app_project_create: first without a lock, so a caller refused there locks nothing
-- and waits for nothing; then under the locks, so the role and the status cannot change between
-- the check and the caller's writes. A caller refused only the second time (the role or the status
-- changed while the call waited) holds both locks until its transaction ends.
--
-- The account row first (FOR SHARE: it conflicts with the FOR NO KEY UPDATE of every path that
-- changes the account's status or a member's role), then the project row. Every path that locks
-- both takes them in this order (decision 0011 §4).
create function app_project_install_owner(p_token_hash pg_catalog.bytea,
                                          p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, account_id pg_catalog.uuid)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_status pg_catalog.text;
  v_role pg_catalog.text;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: the package installation functions require the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.uuid;
    return;
  end if;

  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = v_account for share;
      perform 1 from public.project as p where p.id = p_project_id for no key update;
    end if;
    select p.account_id, a.status, m.account_role into v_account, v_status, v_role
      from public.project as p
      join public.account as a on a.id = p.account_id
      left join public.account_member as m on m.account_id = p.account_id and m.user_id = v_user
     where p.id = p_project_id;
    if v_status is distinct from 'active' or v_role is null then
      return query select 'not_found'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.uuid;
      return;
    end if;
    if v_role <> 'owner' then
      return query select 'forbidden'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.uuid;
      return;
    end if;
  end loop;

  return query select 'owner'::pg_catalog.text, v_user, v_account;
end
$fn$;

revoke all on function app_project_install_owner(pg_catalog.bytea, pg_catalog.uuid) from public;

-- The first call of an installation or its undoing inside the project scope: takes the two locks
-- (held until the transaction ends) and returns the project's name, status and current definition
-- as they are under them. Writes nothing. An archived project is locked and reported as such; the
-- caller refuses it. The application cannot lock the account row itself (no privilege on account).
--
-- An insert into a project table takes only a KEY SHARE lock on the project row (its foreign key),
-- which does not conflict with this one. So every path that writes to a project table first locks
-- the project row FOR SHARE and reads current_definition_id under that lock, and writes nothing
-- when it is null (decision 0011 §4); otherwise a row could land in a project being undone.
create function app_project_install_lock(p_token_hash pg_catalog.bytea,
                                         p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, name pg_catalog.text, status pg_catalog.text,
               current_definition_id pg_catalog.uuid)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
begin
  select o.outcome into v_outcome
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.uuid;
    return;
  end if;
  return query
  select 'locked'::pg_catalog.text, p.name, p.status, p.current_definition_id
    from public.project as p where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_install_lock(pg_catalog.bytea, pg_catalog.uuid) from public;
grant execute on function app_project_install_lock(pg_catalog.bytea, pg_catalog.uuid)
  to qualitek_app_access;

-- Gives the session's user the admin roles of the definition just installed. Bound to that
-- installation: the patch belongs to the project, has no base version, was decided by this user in
-- this transaction (decided_at = now(), the transaction's start) and its package_install version is
-- the project's current definition; otherwise 'invalid_install'. So it cannot serve as a general
-- "make me an administrator" call.
--
-- An admin role has definition "edit", manage_users true and party_scope "all" (decision 0012 §6);
-- the JSON values are compared as JSON, so "true" and 1 are not true. Same rule and same order
-- (byte order) as adminRoleKeys in libs/definition; db/tests/install-roles.test.ts compares them.
-- None: 'no_admin_role'. An active membership gets these roles in place of its old ones; a missing
-- one is added, without a party; an inactive one is left as it is ('member_inactive').
create function app_project_install_roles(p_token_hash pg_catalog.bytea,
                                          p_project_id pg_catalog.uuid,
                                          p_install_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, role_keys pg_catalog.text[])
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_roles pg_catalog.jsonb;
  v_keys pg_catalog.text[];
  v_member pg_catalog.uuid;
  v_active pg_catalog.bool;
begin
  if p_install_patch_id is null then
    raise exception 'app: invalid argument p_install_patch_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id, o.account_id into v_outcome, v_user, v_account
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome, null::pg_catalog.text[];
    return;
  end if;

  select v.document -> 'roles' into v_roles
    from public.definition_patch as dp
    join public.project as p on p.id = dp.project_id
                            and p.current_definition_id = dp.result_version_id
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
                                       and v.source = 'package_install'
   where dp.id = p_install_patch_id
     and dp.project_id = p_project_id
     and dp.base_version_id is null
     and dp.status = 'applied'
     and dp.decided_by = v_user
     and dp.decided_at = pg_catalog.now();
  if not found then
    return query select 'invalid_install'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  if pg_catalog.jsonb_typeof(v_roles) = 'object' then
    select pg_catalog.array_agg(r.key order by r.key collate pg_catalog."C") into v_keys
      from pg_catalog.jsonb_each(v_roles) as r(key, role)
     where r.role -> 'definition' = '"edit"'::pg_catalog.jsonb
       and r.role -> 'manage_users' = 'true'::pg_catalog.jsonb
       and r.role -> 'party_scope' = '"all"'::pg_catalog.jsonb;
  end if;
  if v_keys is null then
    return query select 'no_admin_role'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  select pm.id, pm.active into v_member, v_active
    from public.project_member as pm
   where pm.project_id = p_project_id and pm.user_id = v_user
     for no key update;
  if not found then
    insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                       active, created_by)
    values (v_account, p_project_id, v_user, v_keys, null, true, v_user);
  elsif v_active then
    update public.project_member as pm set role_keys = v_keys where pm.id = v_member;
  else
    return query select 'member_inactive'::pg_catalog.text, null::pg_catalog.text[];
    return;
  end if;

  return query select 'granted'::pg_catalog.text, v_keys;
end
$fn$;

revoke all on function app_project_install_roles(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_project_install_roles(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;

-- Empties the roles of every membership of the project, active or not, while its installation is
-- undone, and returns how many had any. The rows stay (rule 4). Bound to the revert patch: it
-- belongs to the project, wrote no version (so the trigger above made sure it undoes an
-- installation), was decided by this user in this transaction, and the project has no current
-- definition any more; otherwise 'invalid_revert'. An active member who does not own the account
-- stops it ('in_use'): someone else already works in the project. Owners' memberships do not.
create function app_project_uninstall_roles(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
                                            p_revert_patch_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, roles_cleared pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_outcome pg_catalog.text;
  v_user pg_catalog.uuid;
  v_cleared pg_catalog.int4;
begin
  if p_revert_patch_id is null then
    raise exception 'app: invalid argument p_revert_patch_id' using errcode = 'QK010';
  end if;
  select o.outcome, o.user_id into v_outcome, v_user
    from public.app_project_install_owner(p_token_hash, p_project_id) as o;
  if v_outcome <> 'owner' then
    return query select v_outcome, null::pg_catalog.int4;
    return;
  end if;

  if not exists (select 1
                   from public.definition_patch as dp
                   join public.project as p on p.id = dp.project_id
                                           and p.current_definition_id is null
                  where dp.id = p_revert_patch_id
                    and dp.project_id = p_project_id
                    and dp.status = 'reverted'
                    and dp.result_version_id is null
                    and dp.decided_by = v_user
                    and dp.decided_at = pg_catalog.now()) then
    return query select 'invalid_revert'::pg_catalog.text, null::pg_catalog.int4;
    return;
  end if;

  if exists (select 1
               from public.project_member as pm
              where pm.project_id = p_project_id
                and pm.active
                and not exists (select 1 from public.account_member as m
                                 where m.account_id = pm.account_id
                                   and m.user_id = pm.user_id
                                   and m.account_role = 'owner')) then
    return query select 'in_use'::pg_catalog.text, null::pg_catalog.int4;
    return;
  end if;

  update public.project_member as pm set role_keys = '{}'::pg_catalog.text[]
   where pm.project_id = p_project_id and pg_catalog.cardinality(pm.role_keys) > 0;
  get diagnostics v_cleared = row_count;

  return query select 'cleared'::pg_catalog.text, v_cleared;
end
$fn$;

revoke all on function app_project_uninstall_roles(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function app_project_uninstall_roles(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.uuid) to qualitek_app_access;
