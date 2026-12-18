create unique index record_pk_key on record (project_id, type, key) where deleted_at is null;
create index record_type_upd on record (project_id, type, updated_at);
create index record_data_gin on record using gin (data jsonb_path_ops);
create index record_link_to on record_link (to_id, field);
create index record_link_from on record_link (from_id, field);
create index record_change_rec on record_change (record_id, changed_at);
