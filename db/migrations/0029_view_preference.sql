-- How a person has arranged a table on their own screen (decision 0021 §2, "Kişisel düzen"): which
-- columns are hidden, in what order they stand, which groups are open and how high a row is. One row
-- per person, project and view. It is no record: it writes no operation, takes no turn and no lock of
-- the project, and gives no right. What of it is shown, the server decides with the view as this
-- person has it.
--
-- The scope of a project knows the project and not the person, so row level security alone would let
-- one member read the row of another. The application therefore has no privilege on the table at all
-- and works through the two functions below, which find the person from their session.
--
-- Order: this migration first, then the server, which asks for the arrangement with every table; the
-- server before this one runs with it.
-- The functions follow the rules at the top of 0008.

create table view_preference (
  id         uuid primary key default uuidv7(),
  account_id uuid not null,
  project_id uuid not null,
  user_id    uuid not null references app_user (id),
  -- As the schema writes the id of a view. Whether there is such a view, the server asks.
  view_id    text not null check (view_id ~ '^[a-z][a-z0-9_]{0,63}$'),
  -- Empty: as the definition has it. The server takes 16 KiB as it is sent; written out by the
  -- database the same value has up to one space for every comma and colon.
  data       jsonb not null default '{}'
             check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, account_id) references project (id, account_id),
  unique (project_id, user_id, view_id)
);
select qualitek_project_isolation('view_preference');
-- The policy stays, for whoever is granted something here one day.
revoke all on view_preference from qualitek_app_access;

-- What the person of this session has saved for a view: '{}' when nothing, null when they may not
-- enter the project.
create function app_view_preference_read(p_token_hash pg_catalog.bytea,
                                         p_project_id pg_catalog.uuid,
                                         p_view_id pg_catalog.text)
returns pg_catalog.jsonb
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
  if p_view_id is null then
    raise exception 'app: invalid argument p_view_id' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null or not public.app_can_see_project(v_user, p_project_id) then
    return null;
  end if;
  return coalesce(
    (select v.data from public.view_preference as v
      where v.project_id = p_project_id and v.user_id = v_user and v.view_id = p_view_id),
    '{}'::pg_catalog.jsonb);
end
$fn$;

revoke all on function app_view_preference_read(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text)
  from public;
grant execute on function app_view_preference_read(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.text) to qualitek_app_access;

-- Saves the whole arrangement of the person of this session in place of the one before; the last one
-- wins. '{}' is the way back to the definition: no row is ever deleted (rule 4). 'not_found' when they
-- may not enter the project. An archived project takes it too: nothing of the project changes.
create function app_view_preference_write(p_token_hash pg_catalog.bytea,
                                          p_project_id pg_catalog.uuid,
                                          p_view_id pg_catalog.text,
                                          p_data pg_catalog.jsonb)
returns pg_catalog.text
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_user pg_catalog.uuid;
begin
  perform public.auth_require_32(p_token_hash, 'p_token_hash');
  if p_project_id is null then
    raise exception 'app: invalid argument p_project_id' using errcode = 'QK010';
  end if;
  if p_view_id is null or p_view_id operator(pg_catalog.!~) '^[a-z][a-z0-9_]{0,63}$' then
    raise exception 'app: invalid argument p_view_id' using errcode = 'QK010';
  end if;
  if p_data is null or pg_catalog.jsonb_typeof(p_data) <> 'object'
     or pg_catalog.octet_length(p_data::pg_catalog.text) > 32768 then
    raise exception 'app: invalid argument p_data' using errcode = 'QK010';
  end if;
  v_user := public.app_session_user_id(p_token_hash);
  if v_user is null or not public.app_can_see_project(v_user, p_project_id) then
    return 'not_found';
  end if;
  insert into public.view_preference as v (account_id, project_id, user_id, view_id, data)
  select p.account_id, p.id, v_user, p_view_id, p_data
    from public.project as p where p.id = p_project_id
  on conflict (project_id, user_id, view_id)
    do update set data = excluded.data, updated_at = pg_catalog.now();
  return 'saved';
end
$fn$;

revoke all on function app_view_preference_write(pg_catalog.bytea, pg_catalog.uuid, pg_catalog.text,
  pg_catalog.jsonb) from public;
grant execute on function app_view_preference_write(pg_catalog.bytea, pg_catalog.uuid,
  pg_catalog.text, pg_catalog.jsonb) to qualitek_app_access;
