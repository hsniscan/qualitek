import random, uuid, json, time, datetime as dt, subprocess, sys
from common import *
rng = random.Random(42)
def U(): return str(uuid.UUID(int=rng.getrandbits(128), version=4))
NOW = dt.datetime(2026, 12, 1, 8, 0, tzinfo=dt.timezone.utc)
D0 = dt.date(2026, 2, 1); SPAN = 272  # 9 months
def rdate(a=0, b=SPAN): return (D0 + dt.timedelta(days=rng.randint(a, b))).isoformat()
SIZES = [0.5,0.75,1,1.5,2,3,4,6,8,10,12,14,16,18,20,24,30,36,42,48]
SW = [10,9,12,10,14,12,10,9,8,6,6,5,4,3,3,3,2,1.5,1,0.5]
COMP = ['ALPHA','BETA']; AREAS = [f'A{i:02d}' for i in range(10)]
PCLS = [f'PC{i:02d}' for i in range(20)]; FLUID = [f'F{i:02d}' for i in range(15)]
UNITS = ['2010','2020','3010']
METHODS = ['pt','rt','paut','pmi','ferrite','pwht','ht']
REQ = {'pt':([0,10,100],[3,4,3]), 'rt':([0,10,100],[2,5,3]), 'paut':([0,100],[8,2]), 'pmi':([0,100],[7,3]),
       'ferrite':([0,100],[9,1]), 'pwht':([0,100],[9,1]), 'ht':([0,100],[9,1])}

def build_world(proj, acct, nweld, nweldr, npkg, niso, tag):
    """returns (record_rows, link_rows)"""
    recs, links = [], []
    ts = NOW.isoformat()
    def rec(type_, key, data, created=None):
        i = U()
        c = created or ts
        recs.append((i, acct, proj, type_, key, None, None, json.dumps(data), '{}', '{}', 1, DEFV, c, USER1, c, USER1, None, None))
        return i
    isos = []
    for k in range(niso):
        key = f"{UNITS[k % 3]}-C{(k//3) % 10:02d}-ISO-{k:04d}"
        isos.append((rec('isometric', key, {'iso_no': key, 'sheet': 1, 'rev': rng.choice(['0','1','2']), 'pid_no': f'PID-{rng.randint(1,200):03d}'}), key))
    welders = []; prop = []
    for k in range(nweldr):
        key = f'W-{k+1:03d}'
        welders.append((rec('welder', key, {'welder_no': key, 'name': f'Welder {k+1}', 'stamp': f'S{k+1:03d}'}), key))
        prop.append(min(0.2, rng.lognormvariate(-3.6, 0.7)))
    pkgs = []
    for k in range(npkg):
        key = f'TP-{k+1:04d}'
        pkgs.append((rec('test_package', key, {'package_no': key, 'test_medium': rng.choice(['water','air']), 'pressure': rng.choice([10,16,25,40])}), key))
    sizew = rng.choices(SIZES, SW, k=nweld)
    for w in range(nweld):
        iso_id, iso_key = isos[w % niso]
        weld_no = w // niso + 1
        key = f"{iso_key}-{weld_no:03d}"
        welded = rng.random() < 0.75
        size = sizew[w]
        d = {}
        d['iso_no'] = iso_key; d['spool_no'] = f"SP{rng.randint(1,12):02d}"; d['weld_no'] = weld_no
        d['weld_type'] = rng.choices(['BW','SW','FW','LET'], [60,20,15,5])[0]
        d['location'] = rng.choices(['shop','field'], [55,45])[0]
        d['size_inch'] = size
        d['thickness'] = round(rng.choice([3.2,4.0,5.5,6.4,7.1,8.6,11.0,14.3]),1)
        d['schedule'] = rng.choice(['10','20','40','80','160','XXS'])
        d['weld_length'] = round(size*25.4*3.1416, 1)
        d['company'] = rng.choice(COMP); d['area'] = rng.choice(AREAS)
        d['line_no'] = f"{rng.randint(1,40)}\"-P-{rng.randint(1000,9999)}"
        d['piping_class'] = rng.choice(PCLS); d['fluid_code'] = rng.choice(FLUID)
        for n in (1,2):
            d[f'material_{n}'] = rng.choice(['A106B','A333-6','A312-304L','A312-316L','A335-P11','A790-S31803'])
            d[f'grade_{n}'] = rng.choice(['CS','LTCS','SS','DSS','CrMo'])
            d[f'heat_no_{n}'] = f"H{rng.randint(100000,999999)}"
        d['fitup_date'] = rdate(0, 200) if welded else None
        d['fitup_result'] = 'acc' if welded else None
        d['fitup_inspector'] = f"QC{rng.randint(1,15):02d}" if welded else None
        d['weld_date'] = rdate() if welded else None
        d['wps_no'] = f"WPS-{rng.randint(1,40):03d}" if welded else None
        d['process'] = rng.choice(['GTAW','GTAW+SMAW','SMAW','FCAW']) if welded else None
        d['filler_heat'] = f"FH{rng.randint(1000,9999)}" if welded else None
        ws = []
        if welded:
            n1 = rng.randint(0, nweldr-1); ws = [n1]
            if rng.random() < 0.5: ws.append((n1 + rng.randint(1, nweldr-1)) % nweldr)
        d['welder_1'] = welders[ws[0]][1] if ws else None
        d['welder_2'] = welders[ws[1]][1] if len(ws) > 1 else None
        d['visual_result'] = 'acc' if welded else None
        d['visual_date'] = rdate() if welded else None
        has_pkg = rng.random() < 0.6
        pk = rng.randrange(npkg) if has_pkg else None
        d['test_package_no'] = pkgs[pk][1] if has_pkg else None
        d['pid_no'] = f"PID-{rng.randint(1,200):03d}"; d['unit'] = iso_key[:4]; d['system_code'] = f"SYS{rng.randint(1,60):02d}"
        d['insulation'] = rng.choice(['NONE','HOT','COLD','PP']); d['paint_system'] = rng.choice(['P1','P2','P3','GALV'])
        d['line_status'] = 'OPEN'; d['remarks'] = None; d['joint_class'] = rng.choice(['A','B','C'])
        d['pwht_required'] = rng.choice([True, False]); d['drawing_rev'] = rng.choice(['0','1','2','3']); d['sheet_no'] = rng.randint(1,6)
        d['cut_length'] = round(rng.uniform(50,3000),1) if rng.random()<0.3 else None
        rejp = prop[ws[0]] if ws else 0
        for m in METHODS:
            vals, wts = REQ[m]
            req = rng.choices(vals, wts)[0] if welded else None
            if m == 'rt' and welded: req = rng.choices([0,10,100],[2,5,3])[0]
            d[f'{m}_requirement_percent'] = req
            requested = welded and req and rng.random() < (0.75 if m == 'rt' else 0.5)
            reported = requested and rng.random() < 0.8
            d[f'{m}_request_no'] = f"{m.upper()}-REQ-{rng.randint(1,3000):05d}" if requested else None
            d[f'{m}_request_date'] = rdate() if requested else None
            d[f'{m}_report_no'] = f"{m.upper()}-RPT-{rng.randint(1,3000):05d}" if reported else None
            d[f'{m}_report_date'] = rdate() if reported else None
            if reported:
                pr = rejp if m == 'rt' else 0.03
                d[f'{m}_result'] = 'rej' if rng.random() < pr else 'acc'
            else: d[f'{m}_result'] = None
        i = 1
        while len(d) < 110:
            d[f'extra_{i:02d}'] = rng.choice([None, f"v{rng.randint(1,500)}", rng.randint(1,1000), round(rng.random()*100,2)]); i += 1
        wid = rec('weld', key, d, created=(D0 + dt.timedelta(days=rng.randint(0,SPAN))).isoformat())
        for pos, wi in enumerate(ws):
            links.append((U(), acct, proj, wid, 'welders', welders[wi][0], pos, json.dumps({'pass': 'root' if pos == 0 else 'fill'})))
        if welded: links.append((U(), acct, proj, wid, 'isometric', iso_id, 0, None))
        if has_pkg: links.append((U(), acct, proj, wid, 'test_package', pkgs[pk][0], 0, None))
    return recs, links

def main():
    t0 = time.time()
    own = owner()
    own.execute("drop database if exists bench") if False else None
    tl = {}
    worlds = [(PROJ_A, ACC1, 100000, 300, 300, 1200, 'A'), (PROJ_B, ACC1, 20000, 100, 100, 300, 'B'), (PROJ_C, ACC2, 20000, 100, 100, 300, 'C')]
    tg = time.time(); data = [build_world(*w) for w in worlds]; tl['generate_s'] = round(time.time()-tg, 1)
    print('generated', tl, flush=True)
    c = owner()
    tc = time.time()
    with c.cursor() as cur:
        with cur.copy("copy record from stdin") as cp:
            for recs, _ in data:
                for r in recs: cp.write_row(r)
        tl['copy_record_s'] = round(time.time()-tc, 1); tc = time.time()
        with cur.copy("copy record_link from stdin") as cp:
            for _, lk in data:
                for r in lk: cp.write_row(r)
        tl['copy_link_s'] = round(time.time()-tc, 1); tc = time.time()
        # 1,000,000 change rows for main project (SQL-side generation, random record, random time over 9 months)
        cur.execute("create temp table w as select row_number() over () n, id from record where project_id=%s and type='weld'", (PROJ_A,))
        cur.execute("select count(*) from w"); N = cur.fetchone()[0]
        cur.execute("""
          insert into record_change (project_id, operation_id, record_id, path, old_value, new_value, changed_at)
          select %s, md5((g/40)::text)::uuid, w.id,
                 'data.' || (array['line_status','remarks','weld_date','rt_result','rt_request_no','welder_1','test_package_no','fitup_result','visual_result','paint_system'])[1+(g%%10)],
                 to_jsonb('old'||(g%%97)), to_jsonb('new'||(g%%89)),
                 timestamptz '2026-02-01' + (hashint4(g+7)::bigint %% 272 + 272) %% 272 * interval '1 day' + (g%%86400)*interval '1 second'
          from generate_series(1,1000000) g join w on w.n = 1 + (abs(hashint4(g))::bigint %% %s)""", (PROJ_A, N))
        tl['gen_change_s'] = round(time.time()-tc, 1)
    tl['load_total_no_index_s'] = round(time.time()-t0, 1)
    print('loaded', tl, flush=True)
    # indexes
    ti = {}
    for fname in ['02_indexes_base.sql']:
        for stmt in [s.strip() for s in open(BASE+'/scripts/'+fname).read().split(';') if s.strip() and not s.strip().startswith('--')]:
            t = time.time(); c.execute(stmt); name = stmt.split()[2] if stmt.split()[1]=='index' else stmt.split()[3]
            ti[name] = round(time.time()-t, 1); print('index', name, ti[name], flush=True)
    for stmt in [s.strip() for s in open(BASE+'/scripts/03_indexes_core_expr.sql').read().split(';') if s.strip() and not s.strip().startswith('--')]:
        t = time.time(); c.execute(stmt); name = stmt.split()[2]; ti[name] = round(time.time()-t, 1); print('index', name, ti[name], flush=True)
    t = time.time(); c.execute('vacuum analyze record'); c.execute('vacuum analyze record_link'); c.execute('vacuum analyze record_change'); ti['vacuum_analyze_s'] = round(time.time()-t,1)
    c.execute('checkpoint')
    tl['index_build_s'] = ti
    tl['wall_total_s'] = round(time.time()-t0, 1)
    # sizes
    cur = c.cursor()
    sz = {}
    for t in ['record','record_link','record_change']:
        cur.execute("select pg_total_relation_size(%s), pg_table_size(%s), pg_indexes_size(%s), (select reltuples::bigint from pg_class where relname=%s)", (t,t,t,t))
        a = cur.fetchone(); sz[t] = {'total_mb': round(a[0]/1e6,1), 'table_incl_toast_mb': round(a[1]/1e6,1), 'indexes_mb': round(a[2]/1e6,1), 'rows': a[3]}
    cur.execute("select indexrelid::regclass::text, pg_relation_size(indexrelid)/1e6 from pg_index where indrelid in ('record'::regclass,'record_link'::regclass,'record_change'::regclass) order by 2 desc")
    sz['indexes_mb'] = {r[0]: round(float(r[1]),1) for r in cur.fetchall()}
    cur.execute("select count(*) filter (where type='weld'), count(*) from record where project_id=%s", (PROJ_A,)); sz['main_weld_rows'], sz['main_all_rows'] = cur.fetchone()
    cur.execute("select count(*) from record"); sz['record_total_rows'] = cur.fetchone()[0]
    cur.execute("select count(*) from record_link"); sz['link_rows'] = cur.fetchone()[0]
    cur.execute("select count(*) from record_change"); sz['change_rows'] = cur.fetchone()[0]
    cur.execute("select avg(pg_column_size(data)), avg((select count(*) from jsonb_object_keys(data))), avg(length(data::text)) from record where type='weld' and project_id=%s", (PROJ_A,)); a = cur.fetchone()
    sz['avg_weld_data_stored_bytes'] = round(float(a[0])); sz['avg_keys'] = round(float(a[1]),1); sz['avg_json_text_bytes'] = round(float(a[2]))
    cur.execute("select count(*) from record where project_id=%s and type='weld' and data->>'weld_date' is not null", (PROJ_A,)); sz['main_welded'] = cur.fetchone()[0]
    cur.execute("select project_id::text, type, count(*) from record group by 1,2 order by 1,2"); sz['by_project_type'] = [list(r) for r in cur.fetchall()]
    save('load', {'timings': tl, 'sizes': sz})
    print(json.dumps({'timings': tl, 'sizes': sz}, indent=1))
main()
