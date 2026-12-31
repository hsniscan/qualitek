-- Starting a project with a company template (decision 0033 §4, İş 7b, part A2). A template leaves the
-- same trace as an installation of packages: a version, a patch without a base version and one operation,
-- so the count of installations, the undo and its trigger need nothing of their own. Only the source of
-- the version differs, and the function that puts it in force: app_install_set_definition (0018) keeps
-- refusing every source but 'package_install'.
--
-- The functions follow the rules at the top of 0008 and 0042. No package and no role is named (rule 1).

-- 1. The source of the version. Widened only: a server from before this migration works as it did.

alter table definition_version
  drop constraint definition_version_source_check,
  add constraint definition_version_source_check
    check (source in ('screen', 'ai', 'package_install', 'schema_upgrade', 'revert', 'template'));

-- 0009: a patch without a base version may result in the version of a template as well.
create or replace function definition_patch_install_rules() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.base_version_id is null
     and not exists (select 1 from public.definition_version as v
                      where v.id = new.result_version_id
                        and v.project_id = new.project_id
                        and v.source in ('package_install', 'template')
                        and v.parent_id is null) then
    raise exception 'definition_patch %: a patch without a base version must result in a package_install or template version without a parent, in the same project', new.id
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

-- 0011: the version in force may have come from a template as well.
create or replace function app_project_install_roles(p_token_hash pg_catalog.bytea,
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
                                       and v.source in ('package_install', 'template')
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
    update public.project_member as pm
       set role_keys = v_keys, active = true, activated_at = pg_catalog.now()
     where pm.id = v_member;
  end if;

  return query select 'granted'::pg_catalog.text, v_keys;
end
$fn$;

-- 2. What a project is started with.

-- The live template of the project's account, for an active owner of it: 'ready' with the name and the
-- document; otherwise the answer to give, alone. 'template_gone' for one that was removed, never was or
-- belongs to another account alike. A deleted project and an account that is not active are 'not_found',
-- as in app_project_install_owner. Locks and writes nothing.
create function app_template_for_project(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                         p_template_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, name pg_catalog.text, document pg_catalog.jsonb)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_role pg_catalog.text;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_template_id is null then
    raise exception 'app: invalid argument p_template_id' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  select p.account_id, m.account_role into v_account, v_role
    from public.project as p
    join public.account as a on a.id = p.account_id and a.status = 'active'
    join public.account_member as m on m.account_id = p.account_id and m.user_id = v_user and m.active
   where p.id = p_project_id and p.deleted_at is null;
  outcome := case when v_user is null then 'not_authenticated'
                  when v_role is null then 'not_found'
                  when v_role <> 'owner' then 'forbidden' end;
  if outcome is null then
    select 'ready', t.name, t.document into outcome, name, document
      from public.account_template as t
     where t.id = p_template_id and t.account_id = v_account and t.deleted_at is null;
    if not found then
      outcome := 'template_gone';
    end if;
  end if;
  return next;
end
$fn$;

-- Puts the definition of a template in force: app_install_set_definition for an installation, with the
-- same owner, the same two locks and the same conditions, for a version with the source 'template'. The
-- account row is held, and removing a template locks it too, so one of the two comes first.
--
-- Beyond those conditions the document of the version has to be the document of the live template of this
-- account in everything but the name, which has to be that of the project: a faulty handler cannot put
-- any other definition in force this way, such as one with a role that may do more.
--
-- 'activated' when done; otherwise nothing changes: 'demo_project' (a demo project keeps what it was
-- opened with), 'template_gone' or 'invalid_install'. It gives no role: app_project_install_roles comes
-- after it in the same transaction.
create function app_template_set_definition(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
                                            p_patch_id pg_catalog.uuid,
                                            p_template_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_project public.project%rowtype;
  v_document pg_catalog.jsonb;
  v_result pg_catalog.uuid;
begin
  if p_patch_id is null then
    raise exception 'app: invalid argument p_patch_id' using errcode = 'QK010';
  end if;
  if p_template_id is null then
    raise exception 'app: invalid argument p_template_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_project_install_owner(p_token_hash, p_project_id);
  if v_at.outcome <> 'owner' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_project from public.project as p where p.id = p_project_id;
  if v_project.demo_sample is not null then
    return query select 'demo_project'::pg_catalog.text;
    return;
  end if;
  select t.document into v_document
    from public.account_template as t
   where t.id = p_template_id and t.account_id = v_at.account_id and t.deleted_at is null;
  if not found then
    return query select 'template_gone'::pg_catalog.text;
    return;
  end if;

  select v.id into v_result
    from public.definition_patch as dp
    join public.definition_version as v on v.id = dp.result_version_id
                                       and v.project_id = dp.project_id
   where dp.id = p_patch_id
     and dp.project_id = p_project_id
     and dp.base_version_id is null
     and dp.status = 'applied'
     and dp.decided_by = v_at.user_id
     and dp.decided_at = pg_catalog.now()
     and v.source = 'template'
     and v.parent_id is null
     and v.document #> '{project,name}' = pg_catalog.to_jsonb(v_project.name)
     and v.document #- '{project,name}' = v_document #- '{project,name}';
  if not found or v_project.status <> 'active' or v_project.current_definition_id is not null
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
end
$fn$;

revoke all on function app_template_for_project(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
revoke all on function app_template_set_definition(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid) from public;
grant execute on function
  app_template_for_project(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid),
  app_template_set_definition(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;
