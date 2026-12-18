import random, json, time, uuid
from common import *

def setctx(cur, proj=PROJ_A, acct=ACC1):
    cur.execute("select set_config('app.project_id', %s, true), set_config('app.account_id', %s, true)", (proj, acct))

def time_query(conn, sql, params=None, runs=7, fetch=True, proj=PROJ_A, acct=ACC1, gen=None):
    """each run = own transaction, settings set per txn (SET LOCAL equivalent). Times execute+fetch (+commit for writes)."""
    ms = []; nrows = None
    for i in range(runs):
        p = gen(i) if gen else params
        cur = conn.cursor(); setctx(cur, proj, acct)
        t = time.perf_counter()
        cur.execute(sql, p)
        if fetch and cur.description: rows = cur.fetchall(); nrows = len(rows); last = rows[0] if rows else None
        else: nrows = cur.rowcount
        conn.commit()
        ms.append((time.perf_counter() - t) * 1000)
    return ms, nrows

def walk(n, acc):
    nt = n['Node Type']
    acc.append({'node': nt, 'index': n.get('Index Name'), 'rel': n.get('Relation Name'), 'rows': n.get('Actual Rows'), 'loops': n.get('Actual Loops')})
    for c in n.get('Plans', []): walk(c, acc)

def explain(conn, sql, params=None, proj=PROJ_A, acct=ACC1, write=False):
    cur = conn.cursor(); setctx(cur, proj, acct)
    cur.execute("explain (analyze, buffers, format json) " + sql, params)
    j = cur.fetchall()[0][0]
    if isinstance(j, str): j = json.loads(j)
    j = j[0]; conn.rollback()  # rollback so EXPLAIN ANALYZE of writes leaves no trace
    nodes = []; walk(j['Plan'], nodes)
    seq = [n for n in nodes if 'Seq Scan' in n['node']]
    top = j['Plan']
    summ = {'exec_ms': round(j['Execution Time'], 1), 'plan_ms': round(j['Planning Time'], 1),
            'seq_scan': [f"{n['node']} on {n['rel']} (rows={n['rows']})" for n in seq],
            'indexes_used': sorted({n['index'] for n in nodes if n['index']}),
            'scan_nodes': [f"{n['node']}{' '+n['index'] if n['index'] else ''}{' on '+n['rel'] if n['rel'] and not n['index'] else ''} rows={n['rows']}x{n['loops']}" for n in nodes if 'Scan' in n['node']],
            'top_node': f"{top['Node Type']} rows={top.get('Actual Rows')}",
            'shared_hit': top.get('Shared Hit Blocks'), 'shared_read': top.get('Shared Read Blocks'), 'shared_dirtied': top.get('Shared Dirtied Blocks')}
    return summ

def sample_ids(n, seed, welded=True):
    c = owner(); cur = c.cursor()
    cur.execute("select setseed(%s)", (seed / 1000.0,))
    cur.execute("select id::text from record where project_id=%s and type='weld' and deleted_at is null and (%s or true) " + ("and data->>'weld_date' is not null " if welded else "") + "order by random() limit %s", (PROJ_A, True, n))
    r = [x[0] for x in cur.fetchall()]; c.close(); return r

# ---- query texts
SEL20 = ", ".join(f"data->>'{k}' as {k}" for k in ['iso_no','spool_no','weld_no','weld_type','location','size_inch','thickness','company','area','line_no','piping_class','fluid_code','weld_date','wps_no','welder_1','visual_result','test_package_no','rt_result','pt_result','line_status'])
Q1 = f"select id, key, {SEL20} from record where type='weld' and deleted_at is null order by key limit 100"
Q2A = ("select id, key, data->>'weld_date' as weld_date, data->>'iso_no' as iso_no from record where type='weld' and deleted_at is null "
       "and data->>'company' = %s and data->>'area' = %s and data->>'weld_date' between %s and %s order by data->>'weld_date' desc limit 100")
Q2C = ("select count(*) from record where type='weld' and deleted_at is null "
       "and data->>'company' = %s and data->>'area' = %s and data->>'weld_date' between %s and %s")
# GIN-friendly equality form (what you can do with only the jsonb_path_ops GIN index)
Q2B = ("select id, key, data->>'weld_date' as weld_date, data->>'iso_no' as iso_no from record where type='weld' and deleted_at is null "
       "and data @> %s::jsonb and data->>'weld_date' between %s and %s order by data->>'weld_date' desc limit 100")
Q2BC = ("select count(*) from record where type='weld' and deleted_at is null and data @> %s::jsonb and data->>'weld_date' between %s and %s")
Q3 = ("select id, key, (data->>'size_inch')::numeric as size_inch, data->>'rt_result' as rt_result from record where type='weld' and deleted_at is null "
      "and (data->>'size_inch')::numeric >= 24 and data->>'rt_result' is not null order by (data->>'size_inch')::numeric desc limit 100")
Q4 = "select id, key, version from record where type='weld' and deleted_at is null and key = any(%s)"
Q5 = "select id, key from record where type='weld' and deleted_at is null and key ilike '%%2010-C00%%'"
Q6 = ("select data->>'company' as company, date_trunc('week', (data->>'weld_date')::date)::date as wk, count(*) as n, sum((data->>'size_inch')::numeric) as inch "
      "from record where type='weld' and deleted_at is null and data->>'weld_date' is not null group by 1,2 order by 1,2")
Q7 = ("select l.to_id, count(*) as tested, count(*) filter (where r.data->>'rt_result'='rej') as rej, "
      "round(count(*) filter (where r.data->>'rt_result'='rej')::numeric / count(*), 4) as rate "
      "from record_link l join record r on r.id = l.from_id "
      "where l.project_id = current_setting('app.project_id')::uuid and l.field = 'welders' and r.type='weld' and r.deleted_at is null and r.data->>'rt_result' is not null "
      "group by l.to_id having count(*) >= 20 order by rate desc limit 60")
Q8 = ("select count(*) as welds, count(*) filter (where r.data->>'weld_date' is not null) as welded, count(*) filter (where r.data->>'rt_result'='acc') as rt_acc "
      "from record_link l join record r on r.id = l.from_id where l.to_id = %s and l.field = 'test_package' and r.deleted_at is null")
Q9 = ("""with old as (select id, project_id, data->'line_status' as ov from record where id = any(%s) for update),
 upd as (update record r set data = jsonb_set(r.data, '{line_status}', to_jsonb(%s::text)), version = r.version + 1, updated_at = now(), updated_by = %s
         from old where r.id = old.id returning r.id)
 insert into record_change (project_id, operation_id, record_id, path, old_value, new_value, changed_at)
 select old.project_id, %s, old.id, 'data.line_status', old.ov, to_jsonb(%s::text), now() from old""")
Q10 = ("""with src as (select x.key, x.patch from jsonb_to_recordset(%s::jsonb) as x(key text, patch jsonb)),
 old as (select r.id, r.project_id, r.data as od, s.patch from record r join src s on r.key = s.key where r.type='weld' and r.deleted_at is null for update of r),
 upd as (update record r set data = old.od || old.patch, version = r.version + 1, updated_at = now(), updated_by = %s from old where r.id = old.id returning r.id)
 insert into record_change (project_id, operation_id, record_id, path, old_value, new_value, changed_at)
 select old.project_id, %s, old.id, 'data.' || e.key, old.od -> e.key, e.value, now() from old cross join lateral jsonb_each(old.patch) e""")
Q11 = "select id, path, old_value, new_value, changed_at from record_change where record_id = %s order by changed_at"

def q9_gen(idsets, tag):
    def g(i):
        return (idsets[i], f'{tag}-{i}', USER1, str(uuid.uuid4()), f'{tag}-{i}')
    return g
