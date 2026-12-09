import json,csv,glob,math,datetime,collections,os,re,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import airports
# usage: python3 step4_routes_types.py STANDING_DATA_DIR AIRPORT_CODE OUT_CSV LEGS_FILE [LEGS_FILE ...]
# Each legs file is named like arrivals_legs_2026-12-08.jsonl (the date is the UTC archive day).
# Rows are appended to OUT_CSV in the combined CSV format; days already in OUT_CSV are skipped.
# AIRPORT_CODE is a folder under airports/: its ICAO code, home country and carriers, flight-number rules, seat
# overrides and timezone come from airports/<code>/airport.json.
if len(sys.argv)<5: sys.exit('usage: step4_routes_types.py STANDING_DATA_DIR AIRPORT_CODE OUT_CSV LEGS_FILE [LEGS_FILE ...]')
SD=sys.argv[1].rstrip('/'); A=airports.load(sys.argv[2]); OUT=sys.argv[3]; LEGS=sys.argv[4:]
HOME_ICAO=A['icao']; HOME_COUNTRY=A['country']
# airport ICAO -> (country, IATA)
ap={}
for f in glob.glob(SD+'/airports/schema-01/*/*.csv'):
    for r in csv.DictReader(open(f,encoding='utf-8-sig')):
        ap[r['ICAO'] or r['Code']]=(r['CountryISO2'],r['IATA'])
# routes by callsign
routes={}
def route_for(cs):
    p=cs[:3]
    if p in routes: return routes[p].get(cs)
    # Most airlines have one file, XXX-all.csv. Big airlines (THY, AFR and others) are split by the first digit
    # of the flight number into XXX-0.csv to XXX-9.csv, so read every file for the prefix.
    d={}
    for fn in glob.glob(f"{SD}/routes/schema-01/{p[0]}/{p}-*.csv"):
        for r in csv.DictReader(open(fn,encoding='utf-8-sig')): d[r['Callsign']]=r['AirportCodes']
    routes[p]=d; return d.get(cs)
# aircraft type by hex
def acdb(hexid):
    h=hexid.upper(); fn=f"{SD}/aircraft/schema-01/{h[0]}/{h[:2]}/{h[:3]}.csv"
    if not os.path.exists(fn): return None
    for r in csv.reader(open(fn,encoding='utf-8-sig')):
        if r and r[0].upper()==h: return r
    return None
CARGO={'FDX','UPS','DHK','DHX','GTI','CLX','BOX','ABW','TAY','CSS','CKK','CAO','CKS','PAC','QAC','SQC','VDA'}
SEATS={'A21N':200,'A321':200,'A320':180,'A20N':180,'A319':140,'A333':300,'A339':270,'A359':305,'A35K':320,'B789':275,'B78X':300,'B788':250,'B77W':350,'B772':300,'B738':170,'B739':180,'B38M':170,'B39M':180,'AT75':70,'AT76':70,'B350':9,'E190':100,'A332':260,'B763':200,'A388':480,'B744':400,'A306':250,'B752':200,'A310':200,'B737':150,'B734':150,'A318':110,'CRJ9':90,'E195':120,'AT72':70,'B77L':0,'B748':0}
# Airline-specific seat counts of this airport's carriers (airports/<code>/airport.json, "seats")
AIRL={(pre,typ):n for pre,m in A['seats']['airline_type'].items() for typ,n in m.items()}
DEF=A['seats']['airline_default']
# Freighter types: the type itself says cargo. Cargo flight numbers of passenger airlines (4 digits starting with the digit shown):
# CAL5xxx China Airlines Cargo, QTR8xxx Qatar Cargo, CPA8xxx Cathay Cargo, KAL8xxx Korean Air Cargo, THY6xxx Turkish Cargo, UAE9xxx Emirates SkyCargo
FREIGHTERS={'B77L','B748','IL76'}
CARGO_NUM={'CAL':'5','QTR':'8','CPA':'8','KAL':'8','THY':'6','UAE':'9'}
# Carriers of the airport's home country; the others are foreign. The flight-number ranges (airport.json) were read off
# the route-database rows of the first days, so they are a fallback only when the route database has no match.
VN=set(A['classification']['home_carriers'])
INTL_NUM=A['classification']['international_flight_numbers']
def vn_intl(pre,n):
    if not n.isdigit(): return False
    n=int(n)
    return any(lo<=n<hi for lo,hi in INTL_NUM.get(pre,[]))
def seats_for(pre,typ):
    # 'is not None' so a real 0 never falls through to a default (the old 'or' chain turned 0 into 180)
    v=AIRL.get((pre,typ))
    if v is not None: return v
    if not typ and DEF.get(pre) is not None: return DEF[pre]
    v=SEATS.get(typ)
    if v is not None: return v
    v=DEF.get(pre)
    return v if v is not None else 180
COLS=['day_utc_archive','est_touchdown_local','local_hour','callsign','registration','aircraft_type','type_source','origin_iata','origin_icao','origin_country','classification','classification_source','kind','est_seats','coverage_flag']
done=set()
if os.path.exists(OUT):
    done={r['day_utc_archive'] for r in csv.DictReader(open(OUT,encoding='utf-8-sig'))}
tz=airports.tz(A)
out=[]; stats=collections.Counter()
for fn in LEGS:
    day=re.search(r'\d{4}-\d{2}-\d{2}',os.path.basename(fn)).group(0)
    if day in done: print('skip',day,'already in',OUT); continue
    for l in open(fn):
        e=json.loads(l); cs=e['flight'] or ''; pre=cs[:3]
        typ=e['type']; src_t='adsb'
        if not typ:
            r=acdb(e['icao'])
            if r and len(r)>2 and r[2]: typ=r[2]; src_t='aircraft_db'
        if not typ: src_t='unknown'
        rt=route_for(cs) if cs else None
        origin=None;orig_c=None
        if rt:
            codes=rt.split('-')
            if HOME_ICAO in codes:
                i=codes.index(HOME_ICAO)
                if i>0: origin=codes[i-1]
        if origin:
            orig_c=ap.get(origin,(None,None))
            tier='international' if orig_c[0] and orig_c[0]!=HOME_COUNTRY else ('domestic' if orig_c[0]==HOME_COUNTRY else 'unresolved')
            src='route_db'
        elif cs and pre not in VN: tier='international'; src='foreign_carrier'
        elif cs: tier='international' if vn_intl(pre,cs[3:]) else 'domestic'; src='flight_no_heuristic'
        else: tier='unresolved'; src='none'
        num=cs[3:]
        if pre in CARGO or typ in FREIGHTERS or (CARGO_NUM.get(pre) and num.isdigit() and len(num)==4 and num[0]==CARGO_NUM[pre]): kind='cargo'
        elif not cs: kind='unknown'
        else: kind='pax'
        s=seats_for(pre,typ)
        if kind=='cargo': s=0
        lt=datetime.datetime.fromtimestamp(e['t_utc']+180,tz)
        stats[(day,tier,src)]+=1
        out.append({'day_utc_archive':day,'est_touchdown_local':lt.strftime('%Y-%m-%d %H:%M'),'local_hour':lt.hour,'callsign':cs,'registration':e['reg'] or '','aircraft_type':typ or '','type_source':src_t,'origin_iata':orig_c[1] if orig_c else '','origin_icao':origin or '','origin_country':orig_c[0] if orig_c else '','classification':tier,'classification_source':src,'kind':kind,'est_seats':s,'coverage_flag':''})
for k,v in sorted(stats.items()): print(k,v)
new=not os.path.exists(OUT) or os.path.getsize(OUT)==0
with open(OUT,'a',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=COLS)
    if new: w.writeheader()
    w.writerows(out)
print('appended',len(out),'rows to',OUT)
print('type unknown:',sum(1 for o in out if o['type_source']=='unknown'),'filled from db:',sum(1 for o in out if o['type_source']=='aircraft_db'))
