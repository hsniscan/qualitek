-- What an approval was made as, and one party per person and record (decision 0014 §16, İş 4-8).
-- A decided row is frozen, so the roles and the party of the person who decides are written with
-- the decision or never. Every approval is a step_instance row: a workflow step, and a state of the
-- workflow that needs an approval (the state's id is in `step`). A party's own approval is a
-- step_point row.
--
-- Rows written before this migration are left as they are: with which role and for which party they
-- were decided is not in the database, and today's membership is not an answer. The three
-- constraints such a row can break are therefore NOT VALID: PostgreSQL applies them to every row
-- written from here on, an update of an old row included, and does not check the old ones.

-- 1. Decisions. The roles are those of the list the decision was made with: approve_roles for an
-- approval or a rejection, revoke_roles for a revoke row (who may revoke need not be able to
-- approve). decided_party_kind has no CHECK of its own values: only the trigger below writes it,
-- from party.kind.
alter table step_instance
  add column decided_role_keys text[],
  add column decided_party_id uuid,
  add column decided_party_kind text,
  add foreign key (decided_party_id, project_id) references party (id, project_id),
  -- "is false": a null among the roles makes the comparison null and is refused too.
  add constraint step_instance_decided_role_keys_check
    check (cardinality(decided_role_keys) > 0 and ('' = any (decided_role_keys)) is false
           or decided_role_keys is null),
  -- The party may be empty in a decision (an account owner without a party), its kind never.
  add constraint step_instance_decided_as
    check ((decided_by is null) = (decided_role_keys is null)
           and (decided_by is null) = (decided_party_kind is null)
           and (decided_by is not null or decided_party_id is null)) not valid,
  -- Target of state_history_names_approval.
  add constraint step_instance_approval_key
    unique (id, project_id, record_id, workflow, step, status);

-- decided_party_kind is not granted: the application does not write it.
grant update (decided_role_keys, decided_party_id) on step_instance to qualitek_app_access;

-- Everything a record's rule and its screens ask starts at the record; until now only decided
-- attempts had such an index.
create index step_instance_record_idx on step_instance (record_id, workflow, step, attempt_no);

-- 2. Points. acted_* is who closed the point (approved or waived); a closed point is frozen, and
-- is not revoked alone: the attempt is, and the next attempt has its own points. attended_* is who
-- came to a point that is still open, written once and kept when the point is closed later.
alter table step_point
  add column acted_role_keys text[],
  add column attended_by uuid references app_user (id),
  add column attended_at timestamptz;

-- acted_* was the only place for a person: on an attended point it named who attended. Left there
-- it would freeze an open point.
update step_point
   set attended_by = acted_by, attended_at = acted_at, acted_by = null, acted_at = null
 where status = 'attended' and acted_by is not null and acted_at is not null;

alter table step_point
  add constraint step_point_acted_role_keys_check
    check (cardinality(acted_role_keys) > 0 and ('' = any (acted_role_keys)) is false
           or acted_role_keys is null),
  add constraint step_point_closed_as
    check ((status in ('approved', 'waived')) = (acted_by is not null)
           and (acted_by is null) = (acted_at is null)
           and (acted_by is null) = (acted_role_keys is null)) not valid,
  add constraint step_point_attendance
    check ((attended_by is null) = (attended_at is null)
           and (status <> 'attended' or attended_by is not null)
           and (status <> 'invited' or attended_by is null)) not valid;

-- The party a point belongs to is fixed when the point is opened, like its attempt.
revoke update (party_id) on step_point from qualitek_app_access;
grant update (acted_role_keys, attended_by, attended_at) on step_point to qualitek_app_access;

create index step_point_step_instance_idx on step_point (step_instance_id);

create trigger step_point_frozen_when_closed
  before update on step_point
  for each row execute function qualitek_frozen_once_set('acted_at');
create trigger step_point_once_attended
  before update on step_point
  for each row execute function qualitek_write_once('attended_by', 'attended_at');
alter table step_point enable always trigger step_point_frozen_when_closed;
alter table step_point enable always trigger step_point_once_attended;

-- 3. Transitions. A transition that needed an approval names it: an approved row of the same
-- record and workflow whose step is the state entered. Rows here are only added, so a wrong
-- reference could not be corrected. One approval causes one transition; without an approval the
-- column is empty. Whether a state needs one is in the definition, which the database does not
-- know. The engine writes the approval and its transition in one transaction: then a revoked
-- approval has its transition already and causes no other. Written later, the transition could name
-- an approval revoked in between, because a revocation leaves the approved row as it is.
alter table state_history
  add column step_instance_id uuid,
  add column step_instance_status text generated always as
    (case when step_instance_id is not null then 'approved' end) stored,
  add constraint state_history_names_approval
    foreign key (step_instance_id, project_id, record_id, workflow, to_state, step_instance_status)
    references step_instance (id, project_id, record_id, workflow, step, status);

create unique index state_history_one_per_approval on state_history (step_instance_id)
  where step_instance_id is not null;

-- 4. The kind of the party a decision was made for, written by the database. Without a party it is
-- main_contractor: only an account owner acts without one, with a role that needs none (0017), and
-- an approval with neither party nor kind would escape the rule below. A party that is not in the
-- project leaves it empty, and step_instance_decided_as refuses the row.
--
-- It cannot go stale. Once a decision that names the party is committed, app_party_update refuses
-- another kind. While both are under way they meet at the project row: app_party_update holds it
-- `for no key update`, and the trigger takes it `for share` before it reads the kind. The party row
-- itself is not the application's to lock. Every writer holds that lock already (decision 0011
-- §4), so the trigger waits only in a writer that forgot it. Such a writer never writes a wrong
-- kind, but it can deadlock with app_party_update (40P01): a row that names the party, a new point
-- for example, holds the party's key while app_party_update holds the project. The kind has to be
-- read after the wait: with a party a decision requires READ COMMITTED (QK012), a rejection or a
-- revocation too.
create function step_decided_party_kind() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.decided_by is not null and new.decided_party_id is not null then
    if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
      raise exception '%: a decision for a party requires the read committed isolation level',
        tg_table_name
        using errcode = 'QK012';
    end if;
    perform 1 from public.project as p where p.id = new.project_id for share;
  end if;

  new.decided_party_kind := case
    when new.decided_by is null then null
    when new.decided_party_id is null then 'main_contractor'
    else (select pt.kind from public.party as pt
           where pt.id = new.decided_party_id and pt.project_id = new.project_id)
  end;
  return new;
end
$fn$;

revoke all on function step_decided_party_kind() from public;

-- 5. A point is approved while its attempt can still count (QK016): not once the attempt was
-- rejected or its approval revoked. The rule below does not count the points of such an attempt,
-- so a later approval would be a frozen row that says a party approved and stands for nothing. The
-- decision may be on another row of the same attempt. Waiving is left free: it approves nothing.
-- No lock: an approval at the same time as the rejection reads as given before it. That includes a
-- point whose writer did not lock the record first: this question is asked before the rule below
-- waits for the record, so a rejection committed during that wait is not seen and the point is
-- approved. A writer that locks its records first (decision 0014 §11) asks after the wait.
-- An attempt that is not there yet is not refused here but by the rule below.
create function step_point_live_attempt() returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.status is distinct from 'approved' then
    return new;
  end if;
  if exists (select 1 from public.step_instance as s
               join public.step_instance as d
                 on d.project_id = s.project_id
                and d.record_id = s.record_id
                and d.workflow = s.workflow
                and d.step = s.step
                and d.attempt_no = s.attempt_no
              where s.id = new.step_instance_id
                and s.project_id = new.project_id
                and d.status in ('rejected', 'revoked')) then
    raise exception 'step_point %: its attempt was rejected or revoked', new.id
      using errcode = 'QK016';
  end if;
  return new;
end
$fn$;

revoke all on function step_point_live_attempt() from public;

-- 6. One person approves one record for one party (QK015). app_role_check already keeps a person
-- from having the roles of two sides at once; this is about time: an owner who changes their own
-- side, or a person who changes firm, does not approve the same record again for the other one. In
-- the database because an approval cannot be taken out of the history (as separation_of_duty).
--
-- A new approval (a step or a state, or a point) is compared with the person's approvals on the
-- record that stand: approved rows without a revoke row, and approved points whose attempt was
-- neither rejected nor revoked. Refused when the kinds differ, or when both name a party and the
-- parties differ. An approval from before this migration has no kind: it differs from every kind,
-- so its person approves the record again only after it is revoked. Rejecting, revoking, attending
-- and waiving are neither asked nor counted.
--
-- A point approved before its attempt is written is refused with the code of the foreign key. One
-- statement can insert both, the point first, and the foreign key is asked only at its end: without
-- the attempt there is no record to compare, and both rules would pass in silence.
--
-- The record is locked first, so of two approvals at the same time the second waits and then sees
-- the first; that needs a snapshot taken after the wait, hence QK012 outside READ COMMITTED. The
-- lock is a safeguard, not an order: the step or point row is locked before it. Whoever writes
-- several records locks them first, in the order of their ids (decision 0014 §11). A point's kind
-- is read from the party under the project lock, like a decision's; the project comes before the
-- record, as there.
--
-- On step_instance it reads the kind written by the trigger above, which runs first (triggers run
-- in the order of their names). It runs after the freezing triggers, so a row it sees is not
-- approved yet and is not compared with itself; no id is left out of the comparison, because ids
-- are chosen by the client. Reads name the project: the owner is not under row level security.
create function step_approval_one_party() returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_record_id pg_catalog.uuid;
  v_user_id pg_catalog.uuid;
  v_party_id pg_catalog.uuid;
  v_kind pg_catalog.text;
begin
  if new.status is distinct from 'approved' then
    return new;
  end if;
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception '%: an approval requires the read committed isolation level', tg_table_name
      using errcode = 'QK012';
  end if;

  if tg_table_name = 'step_instance' then
    v_record_id := new.record_id;
    v_user_id := new.decided_by;
    v_party_id := new.decided_party_id;
    v_kind := new.decided_party_kind;
  else
    v_user_id := new.acted_by;
    v_party_id := new.party_id;
    perform 1 from public.project as p where p.id = new.project_id for share;
    select s.record_id, pt.kind into v_record_id, v_kind
      from public.step_instance as s
      join public.party as pt on pt.id = new.party_id and pt.project_id = s.project_id
     where s.id = new.step_instance_id
       and s.project_id = new.project_id;
    if v_record_id is null then
      raise exception 'step_point %: no such attempt or party in the project', new.id
        using errcode = '23503';
    end if;
  end if;

  perform 1 from public.record as rc
    where rc.id = v_record_id and rc.project_id = new.project_id
      for no key update;

  if exists (
       select 1 from public.step_instance as s
        where s.project_id = new.project_id
          and s.record_id = v_record_id
          and s.status = 'approved'
          and s.decided_by = v_user_id
          and (s.decided_party_kind is distinct from v_kind or s.decided_party_id <> v_party_id)
          and not exists (select 1 from public.step_instance as r
                           where r.project_id = s.project_id
                             and r.revokes_step_instance_id = s.id))
     or exists (
       select 1 from public.step_instance as s
         join public.step_point as p on p.step_instance_id = s.id and p.project_id = s.project_id
         join public.party as pt on pt.id = p.party_id and pt.project_id = p.project_id
        where s.project_id = new.project_id
          and s.record_id = v_record_id
          and p.status = 'approved'
          and p.acted_by = v_user_id
          and (pt.kind is distinct from v_kind or p.party_id <> v_party_id)
          -- The decision of the attempt may stand on another row of the same attempt.
          and not exists (select 1 from public.step_instance as d
                           where d.project_id = s.project_id
                             and d.record_id = s.record_id
                             and d.workflow = s.workflow
                             and d.step = s.step
                             and d.attempt_no = s.attempt_no
                             and d.status in ('rejected', 'revoked')))
  then
    raise exception '% %: the same person has approved record % for another party', tg_table_name,
      new.id, v_record_id
      using errcode = 'QK015';
  end if;
  return new;
end
$fn$;

revoke all on function step_approval_one_party() from public;

create trigger step_instance_decided_party_kind
  before insert or update on step_instance
  for each row execute function step_decided_party_kind();
create trigger step_instance_one_party
  before insert or update on step_instance
  for each row execute function step_approval_one_party();
create trigger step_point_live_attempt
  before insert or update on step_point
  for each row execute function step_point_live_attempt();
create trigger step_point_one_party
  before insert or update on step_point
  for each row execute function step_approval_one_party();
alter table step_instance enable always trigger step_instance_decided_party_kind;
alter table step_instance enable always trigger step_instance_one_party;
alter table step_point enable always trigger step_point_live_attempt;
alter table step_point enable always trigger step_point_one_party;

-- 7. As in 0014; a decision made for the party counts as use of it too. The question asks all six
-- tables with a foreign key to party, and a test compares the two. "create or replace" keeps the
-- owner and the privileges.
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
                      where rc.project_id = p_project_id and rc.party_id = p_party_id)
          or exists (select 1 from public.step_instance as si
                      where si.project_id = p_project_id and si.decided_party_id = p_party_id)
          or exists (select 1 from public.step_point as sp
                      where sp.project_id = p_project_id and sp.party_id = p_party_id)
          or exists (select 1 from public.state_history as sh
                      where sh.project_id = p_project_id and sh.held_by_party_id = p_party_id))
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
