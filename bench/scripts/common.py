import json, os, statistics, time, psycopg
BASE = '/home/claude/qualitek_bench'
SOCK = BASE + '/pgdata'
RES = BASE + '/results.json'
# fixed ids (synthetic)
ACC1 = 'a0000000-0000-4000-8000-000000000001'
ACC2 = 'a0000000-0000-4000-8000-000000000002'
PROJ_A = 'b0000000-0000-4000-8000-00000000000a'   # main, account 1, 100k welds
PROJ_B = 'b0000000-0000-4000-8000-00000000000b'   # account 1, 20k welds
PROJ_C = 'b0000000-0000-4000-8000-00000000000c'   # account 2, 20k welds
USER1 = 'c0000000-0000-4000-8000-000000000001'
DEFV = 'd0000000-0000-4000-8000-000000000001'

def owner():
    return psycopg.connect(host=SOCK, user='postgres', dbname='bench', autocommit=True, prepare_threshold=None)
def app():
    return psycopg.connect(host=SOCK, user='bench_app', dbname='bench', autocommit=False, prepare_threshold=None)
def save(section, obj):
    d = json.load(open(RES)) if os.path.exists(RES) else {}
    d[section] = obj
    json.dump(d, open(RES, 'w'), indent=1, default=str)
def load():
    return json.load(open(RES))
def stats(ms):
    return {'median_ms': round(statistics.median(ms), 1), 'max_ms': round(max(ms), 1), 'min_ms': round(min(ms), 1), 'runs': [round(x, 1) for x in ms]}
