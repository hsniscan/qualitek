-- Definition group: definition versions, definition patches, packages.

create table definition_version (
  id             uuid primary key default uuidv7(),
  account_id     uuid not null,
  project_id     uuid not null,
  version_no     integer not null check (version_no > 0),
  schema_version text not null,
  document       jsonb not null,
  parent_id      uuid,
  source         text not null
                 check (source in ('screen', 'ai', 'package_install', 'schema_upgrade',
                                   'revert')),
  created_at     timestamptz not null default now(),
  created_by     uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  unique (project_id, version_no),
  unique (id, project_id),
  foreign key (parent_id, project_id) references definition_version (id, project_id)
);
-- A stored version never changes: the application reads and adds versions only. A rollback
-- writes an old version again as a new one (docs/04); project.current_definition_id points at it.
select qualitek_project_isolation('definition_version', append_only => true);

-- The project's current definition must belong to the same project.
alter table project
  add foreign key (current_definition_id, id) references definition_version (id, project_id);

create table definition_patch (
  id                uuid primary key default uuidv7(),
  account_id        uuid not null,
  project_id        uuid not null,
  base_version_id   uuid not null,
  result_version_id uuid,
  patch             jsonb not null,
  reason            text,
  status            text not null default 'proposed'
                    check (status in ('proposed', 'applied', 'rejected', 'reverted')),
  -- A revert row points at the applied patch it undoes; the undone patch stays 'applied'.
  reverts_patch_id  uuid,
  -- ai_job arrives with the balance group (Faz 2); no foreign key yet.
  ai_job_id         uuid,
  impact            jsonb,
  decided_by        uuid references app_user (id),
  decided_at        timestamptz,
  created_at        timestamptz not null default now(),
  created_by        uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  foreign key (base_version_id, project_id) references definition_version (id, project_id),
  foreign key (result_version_id, project_id) references definition_version (id, project_id),
  unique (id, project_id),
  foreign key (reverts_patch_id, project_id) references definition_patch (id, project_id),
  constraint definition_patch_decision_complete
    check ((decided_by is null) = (decided_at is null)),
  -- Only a proposed patch is undecided: every other status carries its decision.
  constraint definition_patch_decision_status
    check ((status = 'proposed') = (decided_at is null)),
  -- applied and reverted wrote a new version; proposed and rejected wrote none.
  constraint definition_patch_result_status
    check ((status in ('applied', 'reverted')) = (result_version_id is not null)),
  constraint definition_patch_result_is_new
    check (result_version_id is null or result_version_id <> base_version_id),
  -- Exactly the revert rows point at a patch, never at themselves.
  constraint definition_patch_revert_target
    check ((status = 'reverted') = (reverts_patch_id is not null)),
  constraint definition_patch_revert_not_self
    check (reverts_patch_id is null or reverts_patch_id <> id)
);
-- What was proposed never changes; the decision (status, result_version_id, decided_*) and the
-- impact are filled in once, and after decided_at is set the row is frozen (as step_instance).
-- reverts_patch_id is set on insert only, so a revert row is inserted already decided (status
-- 'reverted', decided_by, decided_at, result_version_id): a proposed row can never become one.
select qualitek_project_isolation(
  'definition_patch', array['patch', 'base_version_id', 'ai_job_id', 'reason', 'reverts_patch_id']);

-- A patch is reverted at most once.
create unique index definition_patch_reverted_once on definition_patch (reverts_patch_id)
  where reverts_patch_id is not null;

create trigger definition_patch_frozen_when_decided
  before update on definition_patch
  for each row execute function qualitek_frozen_once_set('decided_at');
alter table definition_patch enable always trigger definition_patch_frozen_when_decided;

-- A package is public (account_id null) or belongs to one account. Not project data.
create table package (
  id         uuid primary key default uuidv7(),
  account_id uuid references account (id),
  key        text not null,
  version    text not null,
  kind       text not null,
  title      jsonb not null,
  document   jsonb not null,
  created_at timestamptz not null default now(),
  -- Nullable: public packages are loaded by the platform, not by a user.
  created_by uuid references app_user (id),
  unique nulls not distinct (account_id, key, version)
);

alter table package enable row level security;
alter table package force row level security;
create policy package_read on package for select
  using (account_id is null
         or account_id = nullif(current_setting('app.account_id', true), '')::uuid);
create policy package_insert on package for insert
  with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);
create policy package_update on package for update
  using (account_id = nullif(current_setting('app.account_id', true), '')::uuid)
  with check (account_id = nullif(current_setting('app.account_id', true), '')::uuid);

grant select, insert on package to qualitek_app_access;
select qualitek_grant_app_update('package');
