-- Workflow group: step attempts, party points, state transitions.
--
-- One step_instance row is one attempt of a step. It carries its author in submitted_by from the
-- start (drafts too). Submitting fills submitted_at once; a decision fills decided_by, decided_at
-- and status once, and then the row is frozen. An attempt takes at most one decision (approved or
-- rejected). Undoing an approval never changes that row: it adds a revoke row, inserted already
-- decided (status 'revoked', decided_by, decided_at) with revokes_step_instance_id pointing at
-- the approved row of the same attempt; no row becomes a revoke row by an update. A resubmission
-- is a new row with attempt_no + 1.

create table step_instance (
  id                 uuid primary key default uuidv7(),
  account_id         uuid not null,
  project_id         uuid not null,
  record_id          uuid not null,
  workflow           text not null,
  step               text not null,
  attempt_no         integer not null default 1 check (attempt_no > 0),
  status             text not null default 'draft'
                     check (status in ('draft', 'submitted', 'approved', 'rejected', 'revoked')),
  form_data          jsonb not null default '{}',
  submitted_by       uuid not null references app_user (id),
  submitted_at       timestamptz,
  decided_by         uuid references app_user (id),
  decided_at         timestamptz,
  reject_cause       text,
  reject_note        text,
  due_at             timestamptz,
  operation_id       uuid,
  -- Copied by the engine from the workflow definition when the row is written.
  separation_of_duty boolean not null default false,
  -- On a revoke row: the approved row it undoes. revokes_status is the status that row must have.
  revokes_step_instance_id uuid,
  revokes_status     text generated always as
                     (case when revokes_step_instance_id is not null then 'approved' end) stored,
  created_at         timestamptz not null default now(),
  created_by         uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (record_id, project_id) references record (id, project_id),
  foreign key (operation_id, project_id) references operation (id, project_id),
  unique (id, project_id),
  -- Target of the revoke pointer: a revoke row names an approved row of the same attempt (record,
  -- workflow, step, attempt_no), submitter, submission time and separation_of_duty value, in the
  -- same project. Carrying the flag means a revoke cannot switch it off to let the submitter undo
  -- the approval of their own work.
  constraint step_instance_attempt_key
    unique (id, project_id, record_id, workflow, step, attempt_no, submitted_by, submitted_at,
            separation_of_duty, status),
  constraint step_instance_revokes_approval
    foreign key (revokes_step_instance_id, project_id, record_id, workflow, step, attempt_no,
                 submitted_by, submitted_at, separation_of_duty, revokes_status)
    references step_instance (id, project_id, record_id, workflow, step, attempt_no,
                              submitted_by, submitted_at, separation_of_duty, status),
  constraint step_instance_revoke_target
    check ((status = 'revoked') = (revokes_step_instance_id is not null)),
  constraint step_instance_decided_after_submitted
    check (decided_at is null or decided_at >= submitted_at),
  -- submitted_by is NOT NULL, so the second clause is a guard for a later change, not a gap.
  constraint step_instance_separation_of_duty
    check (not separation_of_duty or decided_by is null
           or (submitted_by is not null and decided_by <> submitted_by)),
  constraint step_instance_decision_complete
    check ((decided_by is null) = (decided_at is null)),
  -- draft and submitted carry no decision; approved, rejected and revoked carry one.
  constraint step_instance_decision_status
    check ((status in ('draft', 'submitted')) = (decided_at is null)),
  -- Every status but draft has been submitted.
  constraint step_instance_submitted_status
    check ((status = 'draft') = (submitted_at is null))
);
-- What the attempt is about and who wrote it never change. separation_of_duty is fixed when the
-- row is written, so a decider cannot switch it off to approve their own submission; that it is
-- true when the workflow asks for it is the engine's job (decision 0008).
-- revokes_step_instance_id is set on insert only: a revoke row is inserted as one.
select qualitek_project_isolation(
  'step_instance',
  array['separation_of_duty', 'record_id', 'workflow', 'step', 'attempt_no', 'submitted_by',
        'revokes_step_instance_id', 'revokes_status']);

-- At most one decision per attempt; revoke rows are separate rows and not counted here.
create unique index step_instance_one_decision on step_instance
  (record_id, workflow, step, attempt_no) where status in ('approved', 'rejected');
-- An approval is revoked at most once.
create unique index step_instance_revoked_once on step_instance (revokes_step_instance_id)
  where revokes_step_instance_id is not null;

create trigger step_instance_frozen_when_decided
  before update on step_instance
  for each row execute function qualitek_frozen_once_set('decided_at');
create trigger step_instance_submitted_at_once
  before update on step_instance
  for each row execute function qualitek_write_once('submitted_at');
alter table step_instance enable always trigger step_instance_frozen_when_decided;
alter table step_instance enable always trigger step_instance_submitted_at_once;

create table step_point (
  id               uuid primary key default uuidv7(),
  account_id       uuid not null,
  project_id       uuid not null,
  step_instance_id uuid not null,
  party_id         uuid not null,
  point_type       text not null check (point_type in ('hold', 'witness', 'review')),
  status           text not null default 'invited'
                   check (status in ('invited', 'attended', 'waived', 'approved')),
  acted_by         uuid references app_user (id),
  acted_at         timestamptz,
  note             text,
  created_at       timestamptz not null default now(),
  created_by       uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (step_instance_id, project_id) references step_instance (id, project_id),
  foreign key (party_id, project_id) references party (id, project_id)
);
-- A point belongs to one attempt; it is not moved to another.
select qualitek_project_isolation('step_point', array['step_instance_id']);

create table state_history (
  id               uuid primary key default uuidv7(),
  account_id       uuid not null,
  project_id       uuid not null,
  record_id        uuid not null,
  workflow         text not null,
  from_state       text,
  to_state         text not null,
  held_by_party_id uuid,
  location         text,
  changed_by       uuid not null references app_user (id),
  changed_at       timestamptz not null default now(),
  note             text,
  created_at       timestamptz not null default now(),
  created_by       uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (record_id, project_id) references record (id, project_id),
  foreign key (held_by_party_id, project_id) references party (id, project_id)
);
-- History: rows are only added.
select qualitek_project_isolation('state_history', append_only => true);
