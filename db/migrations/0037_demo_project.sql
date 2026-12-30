-- The demo project: its mark, its cap and the three functions that open, finish and delete it
-- (decision 0026 §5, part S-4a). An account has at most one that is not deleted. It is an ordinary
-- project inside, but it counts in no cap, is deleted without writing its name, and is never opened
-- again. The server that fills it is part S-4b; removing its rows for good is part S-4c.
--
-- The danger is the other way round: a function that deletes without asking a name must never reach an
-- ordinary project, and made-up records must never be written into one. So the mark is written with
-- the row and never changes (part 1), and "replayed" is answered for a demo project only.
--
-- Order: this migration first, then the server; the server before this one runs with it, but for the
-- moment in which app_my_projects is replaced. The functions follow the rules at the top of 0008.

-- 1. The row. demo_sample: empty for an ordinary project, otherwise the sample it was opened with and
-- the version of that sample. demo_ready_at: when the last of the sample was written. The application
-- reads both and writes neither: its right to update project is given column by column (0001, 0018).
alter table project
  add column demo_sample text,
  add column demo_ready_at timestamptz,
  add constraint project_demo_sample_check
    check (demo_sample ~ '^[a-z][a-z0-9_]{0,59}[.][1-9][0-9]{0,5}$'),
  add constraint project_demo_ready_check
    check (demo_ready_at is null or demo_sample is not null);

-- One demo project that is not deleted per account.
create unique index project_live_demo_key on project (account_id)
  where demo_sample is not null and deleted_at is null;

-- The mark is written when the row is, and never again: an ordinary project cannot become one that is
-- deleted without its name, whoever asks. The owner of the tables is held by it too.
create function project_demo_mark_fixed() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  raise exception 'project %: demo_sample is written with the row and never changes', old.id
    using errcode = 'QK021';
end
$fn$;

revoke all on function project_demo_mark_fixed() from public;

create trigger project_demo_mark_fixed
  before update on project
  for each row when (old.demo_sample is distinct from new.demo_sample)
  execute function project_demo_mark_fixed();
alter table project enable always trigger project_demo_mark_fixed;

-- 2. 0028, with one column more: whether it is a demo project. Its callers are all below.
drop function app_project_trash_lock(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid);

create function app_project_trash_lock(p_token_hash pg_catalog.bytea,
                                       p_account_id pg_catalog.uuid,
                                       p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, user_id pg_catalog.uuid, name pg_catalog.text,
               code pg_catalog.text, deleted_at pg_catalog.timestamptz,
               is_demo pg_catalog.bool)
language plpgsql volatile
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  outcome := case
    when v_at.outcome <> 'owner' then v_at.outcome
    when v_at.account_status <> 'active' then 'account_inactive'
    when not exists (select 1 from public.project as p
                      where p.id = p_project_id and p.account_id = p_account_id) then 'not_found'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(p_project_id));
  perform 1 from public.project as p where p.id = p_project_id for no key update;
  return query
  select 'locked'::pg_catalog.text, v_at.user_id, p.name, p.code, p.deleted_at,
         p.demo_sample is not null
    from public.project as p where p.id = p_project_id;
end
$fn$;

revoke all on function app_project_trash_lock(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;

-- 3. Opening, finishing and deleting the demo project.

-- Opens the demo project of an account, or starts it over: with p_old_project_id, the old one is
-- deleted and the new one opened, both or neither. Any owner of the active account. In this order:
--   conflict       the new id is the old one, or belongs to any project but the one below
--   replayed       the new id is a demo project of this account that this person opened and that is not
--                  deleted. Nothing else may be answered so: whoever asked goes on to write into it
--   not_found      the old id is a project, but not a demo project of this account
--   demo_exists    there is one already, and it is not the old one; its row comes along
--   demo_cleaning  three deleted ones wait for their rows to be removed (S-4c)
-- An old one that is deleted, or is gone for good, is no hindrance: only the new one is opened.
-- The columns come with created, replayed and demo_exists; replaced says that the old one was deleted
-- by this call. The code of a demo project is DENEME, or none when another project has it.
create function app_demo_project_open(
  p_token_hash pg_catalog.bytea,
  p_account_id pg_catalog.uuid,
  p_project_id pg_catalog.uuid,
  p_old_project_id pg_catalog.uuid,
  p_name pg_catalog.text,
  p_timezone pg_catalog.text,
  p_sample pg_catalog.text
) returns table (outcome pg_catalog.text, project_id pg_catalog.uuid, name pg_catalog.text,
                 code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
                 created_at pg_catalog.timestamptz, demo_ready pg_catalog.bool,
                 replaced pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  c_code constant pg_catalog.text := 'DENEME';
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_at pg_catalog.record;
  v_known public.project%rowtype;
  v_live pg_catalog.uuid;
  v_shown pg_catalog.uuid := p_project_id;
  v_replaced pg_catalog.bool := false;
  v_constraint pg_catalog.text;
begin
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  -- As app_project_create.
  if p_timezone is null
     or pg_catalog.starts_with(p_timezone, 'posix/')
     or pg_catalog.starts_with(p_timezone, 'right/')
     or p_timezone in ('localtime', 'posixrules', 'Factory')
     or not exists (select 1 from pg_catalog.pg_timezone_names as z where z.name = p_timezone) then
    raise exception 'app: invalid argument p_timezone' using errcode = 'QK010';
  end if;
  -- Without it an ordinary project would be opened, past the cap.
  if p_sample is null
     or p_sample operator(pg_catalog.!~) '^[a-z][a-z0-9_]{0,59}[.][1-9][0-9]{0,5}$' then
    raise exception 'app: invalid argument p_sample' using errcode = 'QK010';
  end if;

  select * into v_at from public.app_account_owner_lock(p_token_hash, p_account_id);
  outcome := case
    when v_at.outcome <> 'owner' then v_at.outcome
    when v_at.account_status <> 'active' then 'account_inactive'
    when p_project_id = p_old_project_id then 'conflict'
  end;
  if outcome is not null then
    return next;
    return;
  end if;

  -- Every path that opens or deletes a project of the account holds the row that is locked now, so
  -- what is read from here on stays so.
  select p.id into v_live from public.project as p
   where p.account_id = p_account_id and p.demo_sample is not null and p.deleted_at is null;
  select * into v_known from public.project as p where p.id = p_project_id;
  if found then
    outcome := case when v_known.account_id = p_account_id and v_known.created_by = v_at.user_id
                         and v_known.demo_sample is not null and v_known.deleted_at is null
                    then 'replayed' else 'conflict' end;
  elsif exists (select 1 from public.project as p
                 where p.id = p_old_project_id
                   and (p.account_id <> p_account_id or p.demo_sample is null)) then
    outcome := 'not_found';
  elsif v_live is not null and v_live is distinct from p_old_project_id then
    outcome := 'demo_exists';
    v_shown := v_live;
  elsif (select pg_catalog.count(*) from public.project as p
          where p.account_id = p_account_id and p.demo_sample is not null
            and p.deleted_at is not null) >= 3 then
    outcome := 'demo_cleaning';
  end if;
  if outcome in ('conflict', 'not_found', 'demo_cleaning') then
    return next;
    return;
  end if;

  if outcome is null then
    -- From here v_live is the old project or empty. Its turn and its row are taken in the order of
    -- every path that locks both (decision 0018): what runs in it is waited for.
    if v_live is not null then
      perform pg_catalog.pg_advisory_xact_lock(public.app_project_lock_key(v_live));
      perform 1 from public.project as p where p.id = v_live for no key update;
    end if;
    -- Another account may take the same id at this moment (another lock). That ends in the primary
    -- key, and the deletion is undone with it.
    begin
      if v_live is not null then
        update public.project as p set deleted_at = pg_catalog.now(), deleted_by = v_at.user_id
         where p.id = v_live;
        v_replaced := true;
      end if;
      insert into public.project (id, account_id, name, code, timezone, status, created_by,
                                  demo_sample)
      values (p_project_id, p_account_id, v_name,
              case when not exists (select 1 from public.project as p
                                     where p.account_id = p_account_id and p.code = c_code
                                       and p.deleted_at is null) then c_code end,
              p_timezone, 'active', v_at.user_id, p_sample);
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint <> 'project_pkey' then
        raise;
      end if;
      outcome := 'conflict';
      return next;
      return;
    end;
    insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                       active, created_by)
    values (p_account_id, p_project_id, v_at.user_id, '{}'::pg_catalog.text[], null, true,
            v_at.user_id);
    outcome := 'created';
  end if;

  return query
  select outcome, p.id, p.name, p.code, p.timezone, p.status, p.created_at,
         p.demo_ready_at is not null, v_replaced
    from public.project as p where p.id = v_shown;
end
$fn$;

revoke all on function app_demo_project_open(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text) from public;
grant execute on function app_demo_project_open(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid,
  pg_catalog.uuid, pg_catalog.text, pg_catalog.text, pg_catalog.text) to qualitek_app_access;

-- Marks the demo project as filled: any owner of its active account, once its packages are installed
-- ('setup_pending' before). Asked again it answers 'ready' and the time stays. 'not_found' for a
-- deleted one and for an ordinary project. It locks the account first, so it is not called inside a
-- scope that has locked the project.
create function app_demo_project_ready(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                       p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;
  if not v_at.is_demo or v_at.deleted_at is not null then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.project as p
              where p.id = p_project_id and p.current_definition_id is null) then
    return query select 'setup_pending'::pg_catalog.text;
    return;
  end if;

  update public.project as p set demo_ready_at = pg_catalog.now()
   where p.id = p_project_id and p.demo_ready_at is null;
  return query select 'ready'::pg_catalog.text;
end
$fn$;

revoke all on function app_demo_project_ready(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_demo_project_ready(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- Deletes the demo project: any owner of its active account, without writing its name, and for good.
-- An ordinary project is 'not_found' here, whoever asks and however. Asked again, while its rows are
-- still there, it answers the same and writes nothing: changed is false, as in app_project_delete.
create function app_demo_project_delete(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                        p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.bool;
    return;
  end if;
  if not v_at.is_demo then
    return query select 'not_found'::pg_catalog.text, null::pg_catalog.bool;
    return;
  end if;

  update public.project as p set deleted_at = pg_catalog.now(), deleted_by = v_at.user_id
   where p.id = p_project_id and p.demo_sample is not null and p.deleted_at is null;
  return query select 'deleted'::pg_catalog.text, v_at.deleted_at is null;
end
$fn$;

revoke all on function app_demo_project_delete(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  from public;
grant execute on function app_demo_project_delete(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.uuid)
  to qualitek_app_access;

-- 4. The functions of 0028, for a demo project. "create or replace" keeps the owner and the
-- privileges.

-- 'demo_project': this way promises 30 days, and a demo project has none.
create or replace function app_project_delete(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                   p_project_id pg_catalog.uuid, p_name pg_catalog.text)
returns table (outcome pg_catalog.text, restore_until pg_catalog.timestamptz,
               changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
begin
  if p_name is null then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.timestamptz, null::pg_catalog.bool;
    return;
  end if;
  if v_at.is_demo then
    return query select 'demo_project'::pg_catalog.text, null::pg_catalog.timestamptz,
                        null::pg_catalog.bool;
    return;
  end if;
  if public.app_name_as_read(p_name) <> public.app_name_as_read(v_at.name) then
    return query select 'name_mismatch'::pg_catalog.text, null::pg_catalog.timestamptz,
                        null::pg_catalog.bool;
    return;
  end if;

  if v_at.deleted_at is null then
    update public.project as p set deleted_at = pg_catalog.now(), deleted_by = v_at.user_id
     where p.id = p_project_id;
  end if;
  return query
  select 'deleted'::pg_catalog.text, public.app_project_restore_until(p.deleted_at),
         v_at.deleted_at is null
    from public.project as p where p.id = p_project_id;
end
$fn$;

-- A deleted demo project is never opened again ('expired'), and one that is open takes no place.
create or replace function app_project_restore(p_token_hash pg_catalog.bytea, p_account_id pg_catalog.uuid,
                                    p_project_id pg_catalog.uuid)
returns table (outcome pg_catalog.text, code_dropped pg_catalog.bool, changed pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_at pg_catalog.record;
  v_taken pg_catalog.bool;
begin
  select * into v_at from public.app_project_trash_lock(p_token_hash, p_account_id, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;
  if v_at.deleted_at is null then
    return query select 'restored'::pg_catalog.text, false, false;
    return;
  end if;
  if v_at.is_demo
     or public.app_project_restore_until(v_at.deleted_at) <= pg_catalog.now() then
    return query select 'expired'::pg_catalog.text, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;
  if (select pg_catalog.count(*) from public.project as p
       where p.account_id = p_account_id and p.deleted_at is null and p.demo_sample is null)
     >= public.app_project_cap(p_account_id) then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.bool, null::pg_catalog.bool;
    return;
  end if;

  v_taken := exists (select 1 from public.project as p
                      where p.account_id = p_account_id and p.code = v_at.code
                        and p.deleted_at is null);
  update public.project as p
     set deleted_at = null, deleted_by = null, code = case when v_taken then null else p.code end
   where p.id = p_project_id;
  return query select 'restored'::pg_catalog.text, v_taken, true;
end
$fn$;

-- Without the demo projects.
create or replace function app_my_deleted_projects(p_token_hash pg_catalog.bytea)
returns table (project_id pg_catalog.uuid, account_id pg_catalog.uuid,
               account_name pg_catalog.text, name pg_catalog.text, code pg_catalog.text,
               timezone pg_catalog.text, restore_until pg_catalog.timestamptz,
               can_restore pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return;
  end if;
  return query
  with told as (
    select p.id, true as owned
      from public.account_member as m
      join public.project as p on p.account_id = m.account_id
     where m.user_id = v_user and m.account_role = 'owner' and m.active
    union all
    select pm.project_id, false
      from public.project_member as pm
     where pm.user_id = v_user and pm.active
  ), once as (
    select t.id, pg_catalog.bool_or(t.owned) as owned from told as t group by t.id
  )
  select p.id, p.account_id, a.name, p.name, p.code, p.timezone, u.until,
         o.owned and a.status = 'active'
    from once as o
    join public.project as p on p.id = o.id
    join public.account as a on a.id = p.account_id
   cross join lateral (select public.app_project_restore_until(p.deleted_at) as until) as u
   where p.deleted_at is not null
     and p.demo_sample is null
     and u.until > pg_catalog.now()
     and a.status in ('active', 'closed')
   order by 7, 1;
end
$fn$;

-- A deleted demo project is not in the list: nothing of it comes back.
create or replace function app_account_people(p_token_hash pg_catalog.bytea,
                                              p_account_id pg_catalog.uuid)
returns table (user_id pg_catalog.uuid, display_name pg_catalog.text, email pg_catalog.text,
               is_owner pg_catalog.bool, active pg_catalog.bool, person_removed pg_catalog.bool,
               open_invitations pg_catalog.int4, projects pg_catalog.jsonb)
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
     or not public.app_is_account_owner(p_user => v_user, p_account => p_account_id) then
    return;
  end if;

  return query
  -- Each definition is read once, not once per member. admin_alone: what works without a party.
  with places as materialized (
    select p.id, p.name, p.deleted_at is not null as deleted, d.labels, d.admin, d.admin_alone
      from public.project as p
     cross join lateral (
       select pg_catalog.jsonb_object_agg(r.key, r.role -> 'label') as labels,
              pg_catalog.array_agg(r.key) filter (where public.app_role_is_admin(r.role)) as admin,
              pg_catalog.array_agg(r.key) filter (
                where public.app_role_is_admin(r.role)
                  and not public.app_role_needs_party(r.role)) as admin_alone
         from pg_catalog.jsonb_each(public.app_definition_roles(p.id)) as r(key, role)) as d
     where p.account_id = p_account_id
       and (p.deleted_at is null or p.demo_sample is null)
  ), members as materialized (
    select pm.user_id, pm.project_id, pm.role_keys, pm.party_id, pm.active, pl.name, pl.labels,
           pl.deleted,
           pm.active and not pl.deleted
             and coalesce(pm.role_keys && case when pm.party_id is null then pl.admin_alone
                                               else pl.admin end, false) as manages
      from places as pl
      join public.project_member as pm on pm.project_id = pl.id
  ), managers as (
    select m.project_id, pg_catalog.count(*) as total from members as m
     where m.manages group by m.project_id
  ), memberships as (
    select m.user_id, pg_catalog.bool_or(m.active and not m.deleted) as active,
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', m.project_id,
             'name', m.name,
             'active', m.active,
             'deleted', m.deleted,
             'party', case when pt.id is not null then pg_catalog.jsonb_build_object(
                        'id', pt.id, 'name', pt.name, 'kind', pt.kind) end,
             'roles', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'key', k.key, 'label', m.labels -> k.key) order by k.at), '[]')
                         from pg_catalog.unnest(m.role_keys) with ordinality as k(key, at)),
             'sole_manager', m.manages and g.total = 1) order by m.name, m.project_id) as list
      from members as m
      left join managers as g on g.project_id = m.project_id
      left join public.party as pt on pt.id = m.party_id and pt.project_id = m.project_id
     group by m.user_id
  ), people as materialized (
    select am.user_id from public.account_member as am where am.account_id = p_account_id
    union
    select m.user_id from memberships as m
  ), invitations as materialized (
    select i.invitation_id, i.email, i.sender_id
      from public.app_account_open_invitations(p_account_id) as i
  ), waiting as (
    select w.user_id, pg_catalog.count(*) as total
      from (select u.id, i.invitation_id
              from people as pe
              join public.app_user as u on u.id = pe.user_id
              join invitations as i on i.email = pg_catalog.lower(u.email)
            union
            select i.sender_id, i.invitation_id from invitations as i) as w(user_id, invitation_id)
     group by w.user_id
  )
  select u.id, u.display_name, u.email, o.is_owner, o.is_owner or coalesce(m.active, false),
         public.app_person_is_removed(p_user => u.id, p_account => p_account_id),
         coalesce(w.total, 0)::pg_catalog.int4, coalesce(m.list, '[]')
    from people as pe
    join public.app_user as u on u.id = pe.user_id
   cross join lateral (
     select public.app_is_account_owner(p_user => u.id, p_account => p_account_id)
       as is_owner offset 0) as o
    left join memberships as m on m.user_id = u.id
    left join waiting as w on w.user_id = u.id
   order by 2, 1;
end
$fn$;

-- A demo project counts neither as an open nor as a deleted project, and its id is a 'conflict' here.
create or replace function app_project_create(
  p_token_hash pg_catalog.bytea,
  p_project_id pg_catalog.uuid,
  p_account_id pg_catalog.uuid,
  p_name pg_catalog.text,
  p_code pg_catalog.text,
  p_timezone pg_catalog.text
) returns table (outcome pg_catalog.text, project_id pg_catalog.uuid, name pg_catalog.text,
                 code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
                 created_at pg_catalog.timestamptz, retry_after_seconds pg_catalog.int4)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text := pg_catalog.btrim(p_name, ' ');
  v_user pg_catalog.uuid;
  v_role pg_catalog.text;
  v_stored pg_catalog.text;
  v_status pg_catalog.text;
  v_account pg_catalog.uuid;
  v_by pg_catalog.uuid;
  v_id pg_catalog.uuid;
  v_code pg_catalog.text;
  v_zone pg_catalog.text;
  v_at pg_catalog.timestamptz;
  v_deleted pg_catalog.timestamptz;
  v_sample pg_catalog.text;
  v_until pg_catalog.timestamptz;
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'app: app_project_create requires the read committed isolation level'
      using errcode = 'QK012';
  end if;
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_account_id is null then
    raise exception 'app: invalid argument p_account_id' using errcode = 'QK010';
  end if;
  if not public.qualitek_label_ok(v_name, 120) then
    raise exception 'app: invalid argument p_name' using errcode = 'QK010';
  end if;
  if p_code is not null
     and p_code operator(pg_catalog.!~) '^[A-Z0-9][A-Z0-9_-]{0,19}$' then
    raise exception 'app: invalid argument p_code' using errcode = 'QK010';
  end if;
  if p_timezone is null
     or pg_catalog.starts_with(p_timezone, 'posix/')
     or pg_catalog.starts_with(p_timezone, 'right/')
     or p_timezone in ('localtime', 'posixrules', 'Factory')
     or not exists (select 1 from pg_catalog.pg_timezone_names as z where z.name = p_timezone) then
    raise exception 'app: invalid argument p_timezone' using errcode = 'QK010';
  end if;

  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return query select 'not_authenticated'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
    return;
  end if;

  -- Twice: first without a lock (a caller who is not an owner stops here and locks nothing),
  -- then under the lock on the account row, so a status or role change cannot slip between the
  -- check and the insert.
  for v_pass in 1..2 loop
    if v_pass = 2 then
      perform 1 from public.account as a where a.id = p_account_id for no key update;
    end if;
    select a.status into v_status from public.account as a where a.id = p_account_id;
    select m.account_role into v_role
      from public.account_member as m
     where m.account_id = p_account_id and m.user_id = v_user and m.active;
    if v_status is distinct from 'active' or v_role is null then
      return query select 'not_found'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
      return;
    end if;
    if v_role <> 'owner' then
      return query select 'forbidden'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
      return;
    end if;
  end loop;

  select p.account_id, p.created_by, p.name, p.code, p.timezone, p.status, p.created_at,
         p.deleted_at, p.demo_sample
    into v_account, v_by, v_stored, v_code, v_zone, v_status, v_at, v_deleted, v_sample
    from public.project as p where p.id = p_project_id;
  if found then
    if v_account = p_account_id and v_by = v_user and v_deleted is null and v_sample is null then
      return query select 'replayed'::pg_catalog.text, p_project_id, v_stored, v_code, v_zone,
        v_status, v_at, null::pg_catalog.int4;
    else
      return query select 'conflict'::pg_catalog.text, null::pg_catalog.uuid,
        null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
        null::pg_catalog.text, null::pg_catalog.timestamptz, null::pg_catalog.int4;
    end if;
    return;
  end if;

  if (select pg_catalog.count(*) from public.project as p
       where p.account_id = p_account_id and p.deleted_at is null and p.demo_sample is null)
     >= public.app_project_cap(p_account_id) then
    return query select 'limit_reached'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
    return;
  end if;

  -- Counted from the newest: when the one that fills the cap can no longer be opened again, there is
  -- room for a new project.
  select u.until into v_until
    from public.project as p
   cross join lateral (select public.app_project_restore_until(p.deleted_at) as until) as u
   where p.account_id = p_account_id and u.until > pg_catalog.now() and p.demo_sample is null
   order by u.until desc
  offset greatest(20, public.app_project_cap(p_account_id)) - 1
   limit 1;
  if found then
    return query select 'trash_full'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz,
      pg_catalog.ceil(extract(epoch from v_until - pg_catalog.now()))::pg_catalog.int4;
    return;
  end if;

  if p_code is not null and exists (select 1 from public.project as p
                                     where p.account_id = p_account_id and p.code = p_code
                                       and p.deleted_at is null) then
    return query select 'code_taken'::pg_catalog.text, null::pg_catalog.uuid,
      null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.text,
      null::pg_catalog.timestamptz, null::pg_catalog.int4;
    return;
  end if;

  -- The same id from another account at the same moment (another lock) ends in the primary key,
  -- and the code in the unique index; neither is raised. Which one it was is read afterwards.
  insert into public.project as p (id, account_id, name, code, timezone, status, created_by)
  values (p_project_id, p_account_id, v_name, p_code, p_timezone, 'active', v_user)
  on conflict do nothing
  returning p.id, p.name, p.code, p.timezone, p.status, p.created_at
    into v_id, v_stored, v_code, v_zone, v_status, v_at;
  if v_id is null then
    return query
    select case when exists (select 1 from public.project as p where p.id = p_project_id)
                then 'conflict' else 'code_taken' end::pg_catalog.text,
           null::pg_catalog.uuid, null::pg_catalog.text, null::pg_catalog.text,
           null::pg_catalog.text, null::pg_catalog.text, null::pg_catalog.timestamptz,
           null::pg_catalog.int4;
    return;
  end if;

  insert into public.project_member (account_id, project_id, user_id, role_keys, party_id,
                                     active, created_by)
  values (p_account_id, v_id, v_user, '{}'::pg_catalog.text[], null, true, v_user);

  return query select 'created'::pg_catalog.text, v_id, v_stored, v_code, v_zone, v_status, v_at,
    null::pg_catalog.int4;
end
$fn$;

-- Two columns more, which "create or replace" cannot add: the privileges are given again.
drop function app_my_projects(pg_catalog.bytea);

create function app_my_projects(p_token_hash pg_catalog.bytea)
returns table (project_id pg_catalog.uuid, account_id pg_catalog.uuid, name pg_catalog.text,
               code pg_catalog.text, timezone pg_catalog.text, status pg_catalog.text,
               has_definition pg_catalog.bool, created_at pg_catalog.timestamptz,
               is_demo pg_catalog.bool, demo_ready pg_catalog.bool)
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null then
    return;
  end if;
  return query
  with visible as (
    select p.id
      from public.account_member as m
      join public.project as p on p.account_id = m.account_id
     where m.user_id = v_user and m.account_role = 'owner' and m.active
    union
    select pm.project_id
      from public.project_member as pm
     where pm.user_id = v_user and pm.active
  )
  select p.id, p.account_id, p.name, p.code, p.timezone, p.status,
         p.current_definition_id is not null, p.created_at,
         p.demo_sample is not null, p.demo_ready_at is not null
    from visible as v
    join public.project as p on p.id = v.id
    join public.account as a on a.id = p.account_id
   where a.status = 'active' and p.deleted_at is null
   order by 3, 1;
end
$fn$;

revoke all on function app_my_projects(pg_catalog.bytea) from public;
grant execute on function app_my_projects(pg_catalog.bytea) to qualitek_app_access;

-- 5. 0016. 'demo_project': nobody is invited into it, because starting it over would delete their work.
create or replace function app_invitation_create(p_token_hash pg_catalog.bytea, p_project_id pg_catalog.uuid,
                                      p_invitation_id pg_catalog.uuid, p_email pg_catalog.text,
                                      p_role_keys pg_catalog.text[], p_party_id pg_catalog.uuid,
                                      p_invite_token_hash pg_catalog.bytea)
returns table (outcome pg_catalog.text, replaced pg_catalog.bool)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_email pg_catalog.text := pg_catalog.btrim(p_email);
  v_at pg_catalog.record;
  v_known public.invitation%rowtype;
  v_check pg_catalog.record;
  v_member public.project_member%rowtype;
  v_problem pg_catalog.text;
  v_constraint pg_catalog.text;
begin
  if p_invitation_id is null then
    raise exception 'app: invalid argument p_invitation_id' using errcode = 'QK010';
  end if;
  if not public.auth_email_ok(p_email) then
    raise exception 'app: invalid argument p_email' using errcode = 'QK010';
  end if;
  perform public.auth_require_32(p_invite_token_hash, 'p_invite_token_hash');
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    outcome := v_at.outcome;
    return next;
    return;
  end if;

  if exists (select 1 from public.project as p
              where p.id = p_project_id and p.demo_sample is not null) then
    outcome := 'demo_project';
    return next;
    return;
  end if;

  select * into v_known from public.invitation as i where i.id = p_invitation_id;
  if found then
    outcome := case
      when v_known.project_id = p_project_id
           and v_known.created_by = v_at.user_id
           and pg_catalog.lower(v_known.email) = pg_catalog.lower(v_email)
           and v_known.role_keys = (select pg_catalog.array_agg(
                                             k.key order by k.key collate pg_catalog."C")
                                      from pg_catalog.unnest(p_role_keys) as k(key))
           and v_known.party_id = p_party_id
           and v_known.accepted_at is null
           and v_known.revoked_at is null
           and v_known.expires_at > pg_catalog.now() then 'replayed'
      else 'conflict'
    end;
    return next;
    return;
  end if;

  if v_at.project_status <> 'active' then
    outcome := 'project_archived';
    return next;
    return;
  end if;
  if not v_at.has_definition then
    outcome := 'setup_pending';
    return next;
    return;
  end if;
  select * into v_check
    from public.app_role_check(p_project_id => p_project_id, p_role_keys => p_role_keys,
                               p_party_id => p_party_id, p_level => v_at.level,
                               p_party_required => true);
  if v_check.outcome <> 'ok' then
    outcome := v_check.outcome;
    return next;
    return;
  end if;

  -- app_member_touchable is asked only about somebody who has a row here (0014).
  select pm.* into v_member
    from public.app_user as u
    join public.project_member as pm on pm.user_id = u.id and pm.project_id = p_project_id
   where pg_catalog.lower(u.email) = pg_catalog.lower(v_email);
  if v_member.active then
    v_problem := 'already_member';
  elsif v_at.level <> 'owner' then
    if v_member.id is not null then
      v_problem := case
        when public.app_person_is_removed(p_user => v_member.user_id, p_account => v_at.account_id)
          then 'person_removed'
        else nullif(public.app_member_touchable(
                      p_actor => v_at.user_id, p_level => v_at.level,
                      p_project_id => p_project_id, p_user => v_member.user_id), 'ok')
      end;
    end if;
    if v_problem is null and public.app_restricted_invitation_waits(p_project_id, v_email) then
      v_problem := 'role_not_allowed';
    end if;
  end if;

  if v_problem is null
     and ((select pg_catalog.count(*) from public.invitation as i
            where i.project_id = p_project_id
              and i.created_at > pg_catalog.now() - '24 hours'::pg_catalog.interval) >= 100
          or (select pg_catalog.count(*) from public.project_member as pm
               where pm.project_id = p_project_id and pm.active)
             + (select pg_catalog.count(*) from public.invitation as i
                 where i.project_id = p_project_id
                   and i.accepted_at is null
                   and i.revoked_at is null
                   and i.expires_at > pg_catalog.now()
                   and pg_catalog.lower(i.email) <> pg_catalog.lower(v_email)) >= 500) then
    v_problem := 'limit_reached';
  end if;
  if v_problem is not null then
    outcome := v_problem;
    return next;
    return;
  end if;

  -- The old invitation goes first, expired or not: one unclosed invitation per address. The lifetime
  -- is in hours because the length of a "day" depends on the caller's time zone setting.
  begin
    replaced := public.app_invitations_withdraw(
      p_project_ids => array[p_project_id], p_email => v_email, p_sender => null,
      p_actor => v_at.user_id, p_event_id => null) > 0;
    insert into public.invitation (id, account_id, project_id, email, role_keys, party_id,
                                   token_hash, expires_at, created_by)
    values (p_invitation_id, v_at.account_id, p_project_id, v_email, v_check.role_keys, p_party_id,
            p_invite_token_hash, pg_catalog.now() + '168 hours'::pg_catalog.interval,
            v_at.user_id);
  exception when unique_violation then
    -- The same id in another project at the same moment (another lock), or a key that was used
    -- before; the withdrawal above is undone with it. Any other index would be a mistake here.
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint not in ('invitation_pkey', 'invitation_token_hash_key') then
      raise;
    end if;
    outcome := 'conflict';
    replaced := null;
    return next;
    return;
  end;
  perform public.app_people_log(
    p_project_id => p_project_id, p_actor => v_at.user_id,
    p_source_ref => 'invitation:' || p_invitation_id, p_action => 'invited', p_before => null,
    p_after => pg_catalog.jsonb_build_object('role_keys', v_check.role_keys,
                                             'party_id', p_party_id),
    p_event_id => null);

  outcome := 'created';
  return next;
end
$fn$;
