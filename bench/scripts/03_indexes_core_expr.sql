-- the 5 "engine-generated" expression indexes for the filter/sort fields used by Q2/Q3/Q7/Q8
create index rx_weld_date on record (project_id, type, (data->>'weld_date'));
create index rx_size_inch on record (project_id, type, ((data->>'size_inch')::numeric));
create index rx_company   on record (project_id, type, (data->>'company'));
create index rx_area      on record (project_id, type, (data->>'area'));
create index rx_rt_result on record (project_id, type, (data->>'rt_result'));
