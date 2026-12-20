-- History group, part 1: the operation every write belongs to (rule 5).
-- record_change follows in 0006, after the record tables it points to.

create table operation (
  id                   uuid primary key default uuidv7(),
  account_id           uuid not null,
  project_id           uuid not null,
  kind                 text not null
                       check (kind in ('edit', 'bulk_edit', 'import', 'rule_apply',
                                       'definition_change', 'revert')),
  actor_id             uuid not null references app_user (id),
  summary              text,
  started_at           timestamptz not null default now(),
  record_count         integer not null default 0 check (record_count >= 0),
  reverts_operation_id uuid,
  source_ref           text,
  created_at           timestamptz not null default now(),
  created_by           uuid not null references app_user (id),
  foreign key (project_id, account_id) references project (id, account_id),
  unique (id, project_id),
  foreign key (reverts_operation_id, project_id) references operation (id, project_id)
);
-- The engine later fills in summary and record_count; what the operation is, who did it, when it
-- started, what it reverts and where it came from never change.
select qualitek_project_isolation(
  'operation', array['kind', 'actor_id', 'started_at', 'reverts_operation_id', 'source_ref']);
