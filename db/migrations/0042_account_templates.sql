-- Company templates (decision 0033, İş 7b, part A1): the arrangement of a project, kept in the company
-- account under a name so that the next project can start with it. Here: the table, saving, the two
-- lists, another name and removal. Starting a project with a template is 0043.
--
-- The table belongs to an account and not to a project, so it has no project_id and no row level
-- security; instead the application role has no privilege on it at all (as account_member_event, 0011).
-- Only the functions below read and write it, and only the tests guarantee that each of them filters by
-- the account and by the person it found from the session token hash.
--
-- The functions follow the rules at the top of 0008: set search_path = '', every object
-- schema-qualified, no dynamic SQL, PUBLIC revoked, invalid arguments raise QK010 naming the argument,
-- writers raise QK012 outside READ COMMITTED. None of them takes the person as a parameter.

-- 1. The table.

-- source_project_id has no foreign key on purpose: a demo project is purged with all its rows (0038)
-- and what was saved from it stays. Its name is written down when the template is saved. saved_name is
-- the name given then: a repeated request is known by it when the template has another one since.
create table account_template (
  id                  uuid primary key,
  account_id          uuid not null references account (id),
  name                text not null
                      check (public.qualitek_label_ok(name, 120)
                             and name = pg_catalog.btrim(name, ' ')),
  document            jsonb not null,
  schema_version      text not null,
  saved_name          text not null,
  source_project_id   uuid not null,
  source_project_name text not null,
  created_at          timestamptz not null default now(),
  created_by          uuid not null references app_user (id),
  deleted_at          timestamptz,
  deleted_by          uuid references app_user (id),
  constraint account_template_deleted_check check ((deleted_at is null) = (deleted_by is null))
);

create index account_template_account_idx on account_template (account_id, created_at desc);
create index account_template_source_idx on account_template (source_project_id);

revoke all on account_template from public;

-- No row goes away (rule 4), a removed one stays as it is, and of a live one only the name and the
-- removal are written.
create function account_template_guard() returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_kept public.account_template%rowtype;
begin
  if tg_op = 'UPDATE' and old.deleted_at is null then
    v_kept := new;
    v_kept.name := old.name;
    v_kept.deleted_at := old.deleted_at;
    v_kept.deleted_by := old.deleted_by;
    if v_kept is not distinct from old then
      return new;
    end if;
  end if;
  raise exception 'account_template: this % is not allowed', tg_op using errcode = 'QK001';
end
$fn$;

revoke all on function account_template_guard() from public;

create trigger account_template_no_change
  before update or delete on account_template
  for each row execute function account_template_guard();
create trigger account_template_no_truncate
  before truncate on account_template
  for each statement execute function account_template_guard();
alter table account_template enable always trigger account_template_no_change;
alter table account_template enable always trigger account_template_no_truncate;

-- 2. Closed to the application.

-- The definition without what belongs to the one project it comes from: the only place that says what
-- that is (decision 0033 §2). The schema takes no empty name, so '-' stands for it. What has another
-- shape than the schema says is left as it is: the server validates the result.
create function app_template_document(p_document pg_catalog.jsonb)
returns pg_catalog.jsonb
language sql immutable
set search_path = ''
as $fn$
  select p_document
    || case when pg_catalog.jsonb_typeof(p_document -> 'project') = 'object' then
         pg_catalog.jsonb_build_object('project',
           (p_document -> 'project')
           || '{"name": "-", "parties": []}'::pg_catalog.jsonb
           || case when pg_catalog.jsonb_typeof(p_document #> '{project,lists}') = 'object' then
                pg_catalog.jsonb_build_object('lists', (
                  select coalesce(pg_catalog.jsonb_object_agg(l.key,
                           case when pg_catalog.jsonb_typeof(l.value) = 'object'
                                then l.value - 'emails' else l.value end),
                         '{}'::pg_catalog.jsonb)
                    from pg_catalog.jsonb_each(p_document #> '{project,lists}') as l))
              else '{}'::pg_catalog.jsonb end)
       else '{}'::pg_catalog.jsonb end
    || case when pg_catalog.jsonb_typeof(p_document -> 'data_sources') = 'array' then
         pg_catalog.jsonb_build_object('data_sources', (
           select coalesce(pg_catalog.jsonb_agg(
                    case when pg_catalog.jsonb_typeof(s.value) = 'object'
                         then s.value - 'location' else s.value end order by s.ordinality),
                  '[]'::pg_catalog.jsonb)
             from pg_catalog.jsonb_array_elements(p_document -> 'data_sources')
                  with ordinality as s(value, ordinality)))
       else '{}'::pg_catalog.jsonb end
    || case when pg_catalog.jsonb_typeof(p_document -> 'scene') = 'object' then
         pg_catalog.jsonb_build_object('scene', (p_document -> 'scene') - 'origin' - 'ground')
       else '{}'::pg_catalog.jsonb end
    || case when pg_catalog.jsonb_typeof(p_document -> 'views') = 'object' then
         pg_catalog.jsonb_build_object('views', (
           select coalesce(pg_catalog.jsonb_object_agg(v.key,
                    case when pg_catalog.jsonb_typeof(v.value) = 'object'
                         then v.value - 'image' else v.value end),
                  '{}'::pg_catalog.jsonb)
             from pg_catalog.jsonb_each(p_document -> 'views') as v))
       else '{}'::pg_catalog.jsonb end
$fn$;

revoke all on function app_template_document(pg_catalog.jsonb) from public;

-- Why the account takes no template under this name, or null. Asked under the lock on the account row.
-- With p_renamed the template is there already, so only its name is asked about. The two caps are
-- written here and nowhere else. The one that cannot be made room for comes before the other: "remove
-- one first" would not be true.
create function app_template_refusal(p_account pg_catalog.uuid, p_name pg_catalog.text,
                                     p_renamed pg_catalog.uuid)
returns pg_catalog.text
language sql stable
set search_path = ''
as $fn$
  select case
           when pg_catalog.count(*) filter (
                  where t.deleted_at is null
                    and t.id is distinct from p_renamed
                    and public.app_name_as_read(t.name) = public.app_name_as_read(p_name)) > 0
             then 'template_name_taken'
           when p_renamed is not null then null
           when pg_catalog.count(*) >= 100 then 'template_total_reached'
           when pg_catalog.count(*) filter (where t.deleted_at is null) >= 20
             then 'template_limit_reached'
         end
    from public.account_template as t
   where t.account_id = p_account
$fn$;

revoke all on function app_template_refusal(pg_catalog.uuid, pg_catalog.text, pg_catalog.uuid)
  from public;

-- 3. For whoever may change the roles of the project (app_definition_editor).

-- What would be saved from the project now, for the server to validate, and the version it comes from.
-- outcome is 'ready' with the rest; otherwise the answer to give, alone. Locks nothing.
create function app_template_draft(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, document pg_catalog.jsonb, schema_version pg_catalog.text,
               definition_version_id pg_catalog.uuid)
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
  outcome := case
    when v_user is null then 'not_authenticated'
    when public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then null
    when public.app_can_see_project(v_user, p_project_id) then 'forbidden'
    else 'not_found'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  select case when p.status <> 'active' then 'project_archived'
              when d.id is null then 'setup_pending'
              else 'ready' end,
         case when p.status = 'active' then public.app_template_document(d.document) end,
         case when p.status = 'active' then d.schema_version end,
         case when p.status = 'active' then d.id end
    into outcome, document, schema_version, definition_version_id
    from public.project as p
    left join public.definition_version as d
      on d.id = p.current_definition_id and d.project_id = p.id
   where p.id = p_project_id;
  return next;
end
$fn$;

-- Saves the project as a template of its account. p_definition_id is the version the server has
-- validated; the document is copied here, so what is saved is what the project has and never what a
-- request says. Writes nothing into the project.
--
-- The account row FOR NO KEY UPDATE makes two savings of one account wait for each other, and every
-- path that changes a role or a membership locks that row too: the right is asked again under it. The
-- project row is not locked. Whoever is refused before the lock waits for nothing.
--
-- The id, made by the client, is asked before the name and the caps: the same person, project and first
-- name get what they saved, as it is today ('replayed'), renamed or removed since; any other use of the
-- id is a 'conflict'.
create function app_template_save(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                  p_template_id pg_catalog.uuid, p_name pg_catalog.text,
                                  p_definition_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, template_id pg_catalog.uuid, name pg_catalog.text,
               created_at pg_catalog.timestamptz, created_by pg_catalog.uuid)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_user pg_catalog.uuid;
  v_account pg_catalog.uuid;
  v_project public.project%rowtype;
  v_found public.account_template%rowtype;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: app_template_save requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_template_id is null then
    raise exception 'app: invalid argument p_template_id' using errcode = 'QK010';
  end if;
  if p_definition_id is null then
    raise exception 'app: invalid argument p_definition_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  for v_pass in 1..2 loop
    if v_pass = 2 then
      select p.account_id into v_account from public.project as p where p.id = p_project_id;
      perform 1 from public.account as a where a.id = v_account for no key update;
    end if;
    outcome := case
      when v_user is null then 'not_authenticated'
      when public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then null
      when public.app_can_see_project(v_user, p_project_id) then 'forbidden'
      else 'not_found'
    end;
    if outcome is not null then
      return next;
      return;
    end if;
  end loop;

  select * into v_found from public.account_template as t where t.id = p_template_id;
  if not found then
    select * into v_project from public.project as p where p.id = p_project_id;
    outcome := case
      when v_project.status <> 'active' then 'project_archived'
      when v_project.current_definition_id is null then 'setup_pending'
      when v_project.current_definition_id <> p_definition_id then 'state_changed'
      else public.app_template_refusal(v_account, v_name, null)
    end;
    if outcome is not null then
      return next;
      return;
    end if;

    insert into public.account_template as t
           (id, account_id, name, document, schema_version, saved_name, source_project_id,
            source_project_name, created_by)
    select p_template_id, v_account, v_name, public.app_template_document(d.document),
           d.schema_version, v_name, p_project_id, v_project.name, v_user
      from public.definition_version as d
     where d.id = p_definition_id and d.project_id = p_project_id
    -- Somebody of another account, whose row this one does not wait for, had the same id just now.
    on conflict (id) do nothing
    returning t.* into v_found;
    outcome := case when found then 'saved' else 'conflict' end;
  elsif v_found.account_id = v_account and v_found.source_project_id = p_project_id
        and v_found.created_by = v_user and v_found.saved_name = v_name then
    outcome := 'replayed';
  else
    outcome := 'conflict';
  end if;

  if outcome <> 'conflict' then
    template_id := v_found.id;
    name := v_found.name;
    created_at := v_found.created_at;
    created_by := v_found.created_by;
  end if;
  return next;
end
$fn$;

-- The live templates saved from this project, the newest first; no row for anybody who may not change
-- its roles. The id of the project came from a client when the template was saved in its account, so the
-- account is asked as well. Names nobody: the server does, inside the scope.
create function app_project_templates(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid)
returns table (template_id pg_catalog.uuid, name pg_catalog.text,
               created_at pg_catalog.timestamptz, created_by pg_catalog.uuid)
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
  if v_user is null
     or not public.app_definition_editor(p_user => v_user, p_project_id => p_project_id) then
    return;
  end if;

  return query
  select t.id, t.name, t.created_at, t.created_by
    from public.account_template as t
    join public.project as p on p.id = t.source_project_id and p.account_id = t.account_id
   where t.source_project_id = p_project_id
     and t.deleted_at is null
   order by t.created_at desc, t.id desc;
end
$fn$;

-- 4. For the owners of the account.

-- Its live templates, the newest first, with the packages of each and never the document; no row for
-- anybody but an owner of an active account. Who saved it is named as app_project_person_names (0026)
-- names people: somebody who is or was in the project or in the account, null for anybody else.
create function app_account_templates(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid)
returns table (template_id pg_catalog.uuid, name pg_catalog.text,
               created_at pg_catalog.timestamptz, created_by_name pg_catalog.text,
               source_project_name pg_catalog.text, packages pg_catalog.jsonb)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null
     or not public.app_is_account_owner(p_user => v_user, p_account => p_account_id)
     or not exists (select 1 from public.account as a
                     where a.id = p_account_id and a.status = 'active') then
    return;
  end if;

  return query
  select t.id, t.name, t.created_at,
         (select u.display_name from public.app_user as u
           where u.id = t.created_by
             and (exists (select 1 from public.project_member as pm
                           where pm.project_id = t.source_project_id
                             and pm.account_id = t.account_id and pm.user_id = u.id)
                  or exists (select 1 from public.account_member as am
                              where am.account_id = t.account_id and am.user_id = u.id))),
         t.source_project_name,
         (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                   'id', k.key, 'version', k.value -> 'version', 'label', k.value -> 'label')
                   order by k.key), '[]'::pg_catalog.jsonb)
            from pg_catalog.jsonb_each(t.document #> '{project,packages}') as k)
    from public.account_template as t
   where t.account_id = p_account_id
     and t.deleted_at is null
   order by t.created_at desc, t.id desc;
end
$fn$;

-- Another name for a live template of the account. 'renamed' with the template as the list above has
-- it; changed is false when that was its name already. 'template_gone' for one that was removed, never
-- was or belongs to another account alike.
create function app_template_rename(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                    p_template_id pg_catalog.uuid, p_name pg_catalog.text)
returns table (outcome pg_catalog.text, changed pg_catalog.bool, template_id pg_catalog.uuid,
               name pg_catalog.text, created_at pg_catalog.timestamptz,
               created_by_name pg_catalog.text, source_project_name pg_catalog.text,
               packages pg_catalog.jsonb)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_at pg_catalog.record;
  v_was pg_catalog.text;
begin
  if p_template_id is null then
    raise exception 'app: invalid argument p_template_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  if v_at.outcome <> 'owner' or v_at.account_status <> 'active' then
    outcome := case when v_at.outcome <> 'owner' then v_at.outcome else 'account_inactive' end;
    return next;
    return;
  end if;

  select t.name into v_was from public.account_template as t
   where t.id = p_template_id and t.account_id = p_account_id and t.deleted_at is null;
  outcome := case when not found then 'template_gone'
                  else public.app_template_refusal(p_account_id, v_name, p_template_id) end;
  if outcome is not null then
    return next;
    return;
  end if;
  if v_was <> v_name then
    update public.account_template as t set name = v_name
     where t.id = p_template_id and t.account_id = p_account_id;
  end if;
  return query
  select 'renamed'::pg_catalog.text, v_was <> v_name, l.template_id, l.name, l.created_at,
         l.created_by_name, l.source_project_name, l.packages
    from public.app_account_templates(p_token_hash, p_account_id) as l
   where l.template_id = p_template_id;
end
$fn$;

-- Takes a template out of the lists; the row stays (rule 4). One that is out already gives the same
-- answer with changed false. 'template_gone': the account never had it.
create function app_template_remove(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                    p_template_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  if p_template_id is null then
    raise exception 'app: invalid argument p_template_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  if v_at.outcome <> 'owner' or v_at.account_status <> 'active' then
    outcome := case when v_at.outcome <> 'owner' then v_at.outcome else 'account_inactive' end;
    return next;
    return;
  end if;

  update public.account_template as t
     set deleted_at = pg_catalog.now(), deleted_by = v_at.user_id
   where t.id = p_template_id and t.account_id = p_account_id and t.deleted_at is null;
  changed := found;
  outcome := case
    when changed or exists (select 1 from public.account_template as t
                             where t.id = p_template_id and t.account_id = p_account_id)
      then 'removed'
    else 'template_gone'
  end;
  if outcome <> 'removed' then
    changed := null;
  end if;
  return next;
end
$fn$;

revoke all on function app_template_draft(pg_catalog.bytea, pg_catalog.uuid) from public;
revoke all on function app_template_save(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.uuid) from public;
revoke all on function app_project_templates(pg_catalog.bytea, pg_catalog.uuid) from public;
revoke all on function app_account_templates(pg_catalog.bytea, pg_catalog.uuid) from public;
revoke all on function app_template_rename(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.text) from public;
revoke all on function app_template_remove(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function
  app_template_draft(pg_catalog.bytea, pg_catalog.uuid),
  app_template_save(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text,
                    pg_catalog.uuid),
  app_project_templates(pg_catalog.bytea, pg_catalog.uuid),
  app_account_templates(pg_catalog.bytea, pg_catalog.uuid),
  app_template_rename(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid, pg_catalog.text),
  app_template_remove(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;
