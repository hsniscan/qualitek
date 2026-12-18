import sys; sys.path.insert(0, '/home/claude/qualitek_bench/scripts')
from qlib import *
o = owner()
o.execute("vacuum analyze record"); o.execute("vacuum analyze record_change"); o.execute("checkpoint")
CORE = {'rx_weld_date': "(project_id, type, (data->>'weld_date'))", 'rx_size_inch': "(project_id, type, ((data->>'size_inch')::numeric))",
        'rx_company': "(project_id, type, (data->>'company'))", 'rx_area': "(project_id, type, (data->>'area'))", 'rx_rt_result': "(project_id, type, (data->>'rt_result'))"}
TXT = ['piping_class','fluid_code','weld_type','location','test_package_no','wps_no','welder_1','welder_2','visual_result','pt_result','paut_result','pmi_result','ferrite_result','iso_no','line_no','fitup_date','visual_date','rt_report_date','rt_request_date','material_1','system_code','unit','joint_class']
NUM = ['thickness', 'weld_length']
EXTRA = {f'rx_x_{k}': f"(project_id, type, (data->>'{k}'))" for k in TXT}
EXTRA.update({f'rx_x_{k}': f"(project_id, type, ((data->>'{k}')::numeric))" for k in NUM})
EXTRA_NAMES = list(EXTRA)  # 25
def mk(names, defs):
    t = time.time()
    for n in names: o.execute(f"create index {n} on record {defs[n]}")
    o.execute("analyze record"); return round(time.time() - t, 1)
def drop(names):
    for n in names: o.execute(f"drop index if exists {n}")
c = app()
DATES = ('2026-04-01', '2026-08-31')
ids5k = [sample_ids(5000, 51 + i) for i in range(7)]; ids1k = [sample_ids(1000, 71 + i) for i in range(7)]
R = {}
def rec(name, sql, params=None, gen=None, fetch=True, runs=7, plan=True):
    ms, n = time_query(c, sql, params, runs, fetch, gen=gen)
    d = {**stats(ms), 'rows': n}
    if plan: d['plan'] = explain(c, sql, gen(0) if gen else params)
    R[name] = d; print(name, d['median_ms'], d['max_ms'], n, d.get('plan', {}).get('indexes_used'), d.get('plan', {}).get('seq_scan'), flush=True)
# ---- phase A: WITHOUT expression indexes
drop(CORE)
o.execute("analyze record")
GINQ = json.dumps({'company': 'ALPHA', 'area': 'A03'})
rec('noexpr_Q2_list_text_eq', Q2A, ('ALPHA', 'A03') + DATES)
rec('noexpr_Q2_count_text_eq', Q2C, ('ALPHA', 'A03') + DATES)
rec('noexpr_Q2_list_gin_containment', Q2B, (GINQ,) + DATES)
rec('noexpr_Q2_count_gin_containment', Q2BC, (GINQ,) + DATES)
rec('noexpr_Q3', Q3)
rec('noexpr_Q6', Q6)
rec('noexpr_Q9_1000', Q9, gen=q9_gen(ids1k, 'n1k'), fetch=False)
rec('noexpr_Q9_5000', Q9, gen=q9_gen(ids5k, 'n5k'), fetch=False)
save('noexpr_comparison', dict(R))
# ---- scaling of Q9(5000) with number of expression indexes
SC = {}
def q9_state(label, nidx, build_s=None):
    o.execute("vacuum analyze record"); o.execute("checkpoint")
    ms, n = time_query(c, Q9, None, 7, False, gen=q9_gen(ids5k, f's{nidx}'))
    cur = o.cursor(); cur.execute("select pg_indexes_size('record')/1e6"); sz = float(cur.fetchone()[0])
    SC[label] = {**stats(ms), 'expr_indexes': nidx, 'record_indexes_mb': round(sz, 1), 'build_s': build_s}
    print(label, SC[label]['median_ms'], SC[label]['max_ms'], flush=True)
q9_state('0_expr_idx', 0)
# diagnostic: GIN cost itself
o.execute("drop index record_data_gin"); q9_state('0_expr_idx_and_NO_GIN(diagnostic)', 0)
t = time.time(); o.execute("create index record_data_gin on record using gin (data jsonb_path_ops)"); SC['gin_rebuild_s'] = round(time.time() - t, 1)
b = mk(list(CORE), {**CORE}); q9_state('5_expr_idx', 5, b)
b = mk(EXTRA_NAMES[:10], EXTRA); q9_state('15_expr_idx', 15, b)
b = mk(EXTRA_NAMES[10:], EXTRA); q9_state('30_expr_idx', 30, b)
save('scaling_q9_5000', SC)
# phase C: queries again with 30 idx present? (Q2/Q3 sanity) - restore to core 5 for cleanliness
drop(EXTRA_NAMES); o.execute("analyze record")
print(json.dumps(SC, indent=1))
