-- The columns that were added to the table for an upload (decision 0036 §6): when the upload is undone,
-- the page asks whether those that are left empty shall go. They are given once, when the upload is
-- opened, and the server keeps only those the history of the definition bears out; the application may
-- not update them. They give no right: everything is asked again when a column is taken away.
alter table import_run
  add column new_fields text[] not null default '{}',
  add constraint import_run_new_fields check (
    cardinality(new_fields) <= 30 and array_position(new_fields, null) is null);
