-- Work given to a party (decision 0014 §7): an authorized person assigns a record to an inspection
-- company. A decision of its own, not a property of the record: who made it and when counts, and a
-- record may be assigned to several parties at once. The row filter reads the live rows.

-- 1. An assignment is ended as a link is removed: deleted_at and deleted_by are filled together,
-- never a physical DELETE (rule 4). Which record is whose job never changes: another party is
-- another row. Whether the type may be assigned, and to which kinds of party, says the definition;
-- the engine asks it.
create table record_assignment (
  id         uuid primary key default uuidv7(),
  account_id uuid not null,
  project_id uuid not null,
  record_id  uuid not null,
  party_id   uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid not null references app_user (id),
  deleted_at timestamptz,
  deleted_by uuid references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (record_id, project_id) references record (id, project_id),
  foreign key (party_id, project_id) references party (id, project_id),
  check ((deleted_at is null) = (deleted_by is null))
);
select qualitek_project_isolation('record_assignment', array['record_id', 'party_id']);

-- A record is assigned to a party once at a time; an ended assignment is history and may be followed
-- by another. The first index also answers "is this record assigned to the party", the second one
-- "what is": both ask live rows only.
create unique index record_assignment_live on record_assignment (record_id, party_id)
  where deleted_at is null;
create index record_assignment_party on record_assignment (project_id, party_id)
  where deleted_at is null;

-- 2. As in 0022, with the assignments, ended ones too: the kind of a party decides whether it may be
-- given work. "create or replace" keeps the owner and the privileges.
create or replace function app_party_update(p_token_hash pg_catalog.bytea,
                                            p_project_id pg_catalog.uuid,
                                            p_party_id pg_catalog.uuid, p_name pg_catalog.text,
                                            p_kind pg_catalog.text)
returns table (outcome pg_catalog.text)
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_name pg_catalog.text;
  v_at pg_catalog.record;
  v_old public.party%rowtype;
begin
  if p_party_id is null then
    raise exception 'app: invalid argument p_party_id' using errcode = 'QK010';
  end if;
  v_name := public.app_party_args(p_name, p_kind);
  select * into v_at from public.app_people_lock(p_token_hash, p_project_id);
  if v_at.outcome <> 'locked' then
    return query select v_at.outcome;
    return;
  end if;

  select * into v_old from public.party as pt
   where pt.id = p_party_id and pt.project_id = p_project_id;
  if not found then
    return query select 'not_found'::pg_catalog.text;
    return;
  end if;
  if v_at.project_status <> 'active' then
    return query select 'project_archived'::pg_catalog.text;
    return;
  end if;
  if v_old.name = v_name and v_old.kind = p_kind then
    return query select 'updated'::pg_catalog.text;
    return;
  end if;

  if v_old.kind <> p_kind
     and (exists (select 1 from public.project_member as pm
                   where pm.project_id = p_project_id and pm.party_id = p_party_id)
          or exists (select 1 from public.invitation as i
                      where i.project_id = p_project_id and i.party_id = p_party_id)
          or exists (select 1 from public.record as rc
                      where rc.project_id = p_project_id
                        and (rc.party_id = p_party_id or rc.second_party_id = p_party_id
                             or rc.created_party_id = p_party_id))
          or exists (select 1 from public.step_instance as si
                      where si.project_id = p_project_id and si.decided_party_id = p_party_id)
          or exists (select 1 from public.step_point as sp
                      where sp.project_id = p_project_id and sp.party_id = p_party_id)
          or exists (select 1 from public.state_history as sh
                      where sh.project_id = p_project_id and sh.held_by_party_id = p_party_id)
          or exists (select 1 from public.record_assignment as ra
                      where ra.project_id = p_project_id and ra.party_id = p_party_id))
  then
    return query select 'party_in_use'::pg_catalog.text;
    return;
  end if;
  if exists (select 1 from public.party as pt
              where pt.project_id = p_project_id and pt.name = v_name and pt.id <> p_party_id) then
    return query select 'name_taken'::pg_catalog.text;
    return;
  end if;

  update public.party as pt set name = v_name, kind = p_kind
   where pt.id = p_party_id and pt.project_id = p_project_id;
  perform public.app_people_log(p_project_id, v_at.user_id, 'party:' || p_party_id, 'party_changed',
    pg_catalog.jsonb_build_object('name', v_old.name, 'kind', v_old.kind),
    pg_catalog.jsonb_build_object('name', v_name, 'kind', p_kind), null);

  return query select 'updated'::pg_catalog.text;
end
$fn$;
