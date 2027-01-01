-- Reads the rows that were there before 0048 once. Apart from it, because whoever reads and writes the history goes on
-- meanwhile: this takes a lock that stands in nobody's way, and that of 0048 is gone by now.

alter table record_change validate constraint record_change_path;
alter table record_change validate constraint record_change_place;
