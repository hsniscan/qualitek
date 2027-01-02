-- The same file uploaded a second time (decision 0035 §5, 252): which uploads read one and the same file
-- that was taken out of a table. file_source is a short digest of the sealed mark of that file, which is
-- another one each time a table is taken out; the mark itself is not kept. Empty: any other file. It is
-- given once, when the upload is opened, so the application may not update it. It gives no right: it
-- only says which changes are told as those of the file the person has in front of them.
alter table import_run
  add column file_source text,
  add constraint import_run_file_source check (file_source ~ '^[A-Za-z0-9_-]{22}$');
create index import_run_project_source on import_run (project_id, file_source)
  where file_source is not null;
