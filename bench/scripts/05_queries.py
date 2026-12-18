import sys; sys.path.insert(0, '/home/claude/qualitek_bench/scripts')
from qlib import *
import psycopg
o = owner(); oc = o.cursor()
oc.execute("select array(select key from record where project_id=%s and type='weld' order by random() limit 1000)", (PROJ_A,)); KEYS = oc.fetchone()[0]
oc.execute("select id::text from record where project_id=%s and type='test_package' and key='TP-0100'", (PROJ_A,)); PKG = oc.fetchone()[0]
oc.execute("select record_id::text, count(*) c from record_change group by 1 order by c desc limit 1"); HIST_MAX = oc.fetchone()
oc.execute("select record_id::text, count(*) c from record_change group by 1 having count(*) = 10 limit 1"); HIST_TYP = oc.fetchone()
ids1k = [sample_ids(1000, 11 + i) for i in range(7)]; ids5k = [sample_ids(5000, 31 + i) for i in range(7)]
oc.execute("select key from record where project_id=%s and type='weld' order by random() limit 5000", (PROJ_A,)); K5 = [r[0] for r in oc.fetchall()]
def patches(i):
    return json.dumps([{'key': k, 'patch': {'line_status': f'IMP{i}', 'remarks': f'imp-{i}', 'paint_system': 'P2', 'insulation': 'HOT', 'joint_class': 'B', 'drawing_rev': str(i)}} for k in K5])
DATES = ('2026-04-01', '2026-08-31')
c = app()
R = {}
def rec(name, sql, params=None, runs=7, gen=None, fetch=True):
    ms, n = time_query(c, sql, params, runs, fetch, gen=gen)
    pl = explain(c, sql, gen(0) if gen else params)
    R[name] = {**stats(ms), 'rows': n, 'plan': pl}
    print(name, R[name]['median_ms'], R[name]['max_ms'], n, pl['indexes_used'], pl['seq_scan'], flush=True)
def go(state):
    rec('Q1', Q1)
    rec('Q2_list', Q2A, ('ALPHA', 'A03') + DATES)
    rec('Q2_count', Q2C, ('ALPHA', 'A03') + DATES)
    rec('Q3', Q3)
    rec('Q4', Q4, (KEYS,))
    rec('Q5_ilike_no_trgm', Q5)
    rec('Q6', Q6)
    rec('Q7', Q7)
    rec('Q8', Q8, (PKG,))
    rec('Q11_typical_10_changes', Q11, (HIST_TYP[0],))
    rec('Q11_busiest_record_%d_changes' % HIST_MAX[1], Q11, (HIST_MAX[0],))
go('with')
# writes last
rec('Q9_1000', Q9, gen=q9_gen(ids1k, 'f1k'), fetch=False)
rec('Q9_5000', Q9, gen=q9_gen(ids5k, 'f5k'), fetch=False)
rec('Q10_import_5000x6', Q10, gen=lambda i: (patches(i), USER1, str(uuid.uuid4())), fetch=False)
save('queries_core5_expr_indexes', R)
# Q12 isolation
iso = {}
def one(sql, params=None, proj=PROJ_B, acct=ACC1, set_ctx=True, conn=None):
    cn = conn or app(); cur = cn.cursor()
    try:
        if set_ctx: setctx(cur, proj, acct)
        cur.execute(sql, params); r = cur.fetchall(); cn.rollback(); return r
    except Exception as e:
        cn.rollback(); return f'ERROR: {type(e).__name__}: {str(e).splitlines()[0]}'
oc.execute("select id::text from record where project_id=%s and type='weld' limit 1", (PROJ_A,)); idA = oc.fetchone()[0]
iso['control_as_A_count_weld'] = one("select count(*) from record where type='weld'", proj=PROJ_A)
iso['as_B_select_A_id'] = one("select count(*) from record where id=%s", (idA,))
iso['as_B_select_where_project_eq_A'] = one("select count(*) from record where project_id=%s", (PROJ_A,))
iso['as_B_count_all'] = one("select count(*) from record")
iso['as_A_but_account2'] = one("select count(*) from record where type='weld'", proj=PROJ_A, acct=ACC2)
iso['no_settings_fresh_session'] = one("select count(*) from record", set_ctx=False)
cn = app(); cur = cn.cursor(); setctx(cur); cn.commit()  # setting now exists (empty) in this session
iso['no_settings_after_txn_local_reset_same_session'] = one("select count(*) from record", set_ctx=False, conn=cn)
cn2 = app()
try:
    cur = cn2.cursor(); setctx(cur, PROJ_B, ACC1)
    cur.execute("insert into record (id,account_id,project_id,type,key,definition_version_id,created_at,created_by,updated_at,updated_by) values (gen_random_uuid(),%s,%s,'weld','X-1',%s,now(),%s,now(),%s)", (ACC1, PROJ_A, DEFV, USER1, USER1))
    iso['as_B_insert_into_A'] = 'INSERTED (leak)'
except Exception as e: iso['as_B_insert_into_A'] = f'ERROR: {str(e).splitlines()[0]}'
cn2.rollback()
cn3 = app(); cur = cn3.cursor(); setctx(cur, PROJ_B, ACC1)
cur.execute("update record set version=version where project_id=%s", (PROJ_A,)); iso['as_B_update_A_rows_affected'] = cur.rowcount; cn3.rollback()
iso['as_B_record_change_rows_of_A_visible (no RLS on this table in the design)'] = one("select count(*) from record_change where project_id=%s", (PROJ_A,))
iso['as_B_record_link_rows_of_A_visible (no RLS on this table in the design)'] = one("select count(*) from record_link where project_id=%s", (PROJ_A,))
print(json.dumps(iso, indent=1, default=str))
save('Q12_isolation', iso)
save('inputs', {'hist_max': HIST_MAX, 'hist_typ': HIST_TYP, 'package': 'TP-0100'})
