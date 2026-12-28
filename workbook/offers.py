# ---------- Offers
ofr['code']=ofr['Offer Code'].astype(str).str.strip().str.upper()
for c in ['Book From','Book To','Travel From','Travel To']: ofr[c]=pd.to_datetime(ofr[c],errors='coerce')
def mx(s): return pd.NaT if s.isna().any() else s.max()
og=ofr.groupby(['Property','code'],as_index=False).agg(name=('Offer Name','first'),type=('Offer Type','first'),City=('City','first'),Country=('Country','first'),owner=('Contract Owner','first'),contracts=('Contract ID','nunique'),bf=('Book From','min'),bt=('Book To',mx),tf=('Travel From','min'),tt=('Travel To',mx),upd=('Last Updated','max'))
net=d[d.net]
def og_(q,pre): return q.groupby(['Property','ocode']).agg(**{pre+'b':('Booking ID','nunique'),pre+'rn':('rn','sum'),pre+'v':('val','sum')})
q26=d[d.Y26]; 
m=og.set_index(['Property','code'])
for pre,q in [('y',net[net.Y26]),('q',net[net.day>=D90]),('m',net[net.L4])]:
    j=og_(q,pre); j.index.names=['Property','code']; m=m.join(j)
j=pd.DataFrame({'ga':q26.groupby(['Property','ocode'])['Booking ID'].nunique(),'gc':q26[q26.canc].groupby(['Property','ocode'])['Booking ID'].nunique()}); j.index.names=['Property','code']
m=m.join(j).reset_index()
m=m.join(net[net.day>=D90].groupby('Property')['Booking ID'].nunique().rename('pq'),on='Property')
for c in ['yb','yrn','yv','qb','qrn','qv','mb','mrn','mv','ga','gc','pq']: m[c]=m[c].fillna(0)
m['age']=(TODAY-m.bf).dt.days
def verdict(r):
    if r.bf>TODAY: return 'Not started yet'
    if r.qb>=10: return 'A. Working well (10+ bookings in 90 days)'
    if r.qb>=3: return 'B. Working (3-9 bookings in 90 days)'
    if r.qb>=1: return 'C. Weak (1-2 bookings in 90 days)'
    if r.age<28: return 'D. Too new to judge (<28 days)'
    if r.pq>=10: return 'E. NOT working: hotel sells, offer does not'
    return 'F. No use: hotel itself barely selling'
m['verdict']=[verdict(r) for r in m.itertuples()]
def expiry(x):
    if pd.isna(x): return 'Open-ended'
    n=(x-TODAY).days
    return 'Expired' if n<0 else '≤7 days' if n<=7 else '≤30 days' if n<=30 else '31-90 days' if n<=90 else '90+ days'
m['bexp']=m.bt.map(expiry); m['texp']=m.tt.map(expiry)
m['end']=m[['bt','tt']].min(axis=1); m['days']=(m.end-TODAY).dt.days
os_=sheet('Offers','Are the offers working, and which are expiring?',f"Live offer file. Bookings are matched on property + offer code. 90 days = {span(D90,ASOF)}. A code shared by several contracts of a hotel is counted once.")
def ofs(keys):
    f=m.groupby(keys).agg(n=('code','size'),used=('qb',lambda s:(s>0).sum()),qb=('qb','sum'),qv=('qv','sum'),yb=('yb','sum'),yv=('yv','sum'),ga=('ga','sum'),gc=('gc','sum')).reset_index(); return f
def ofcols(keys): return [(k,'text',k) for k in keys]+[('Live offers','int','n'),('Used in last 90d','int','used'),('% used','pct',ratio('Used in last 90d','Live offers')),('Bookings 90d','int','qb'),('Value 90d','eur','qv'),('Bookings 2026','int','yb'),('Value 2026','eur','yv'),('All bkgs 2026','int','ga'),('Cancelled','int','gc'),('Canc %','pct',ratio('Cancelled','All bkgs 2026'))]
m['Status']=m.verdict
for label,keys in [('Verdict',['Status']),('By offer type',['type']),('By country',['Country']),('By contract owner',['owner']),('Booking-window expiry',['bexp']),('Travel-window expiry',['texp'])]:
    f=ofs(keys).sort_values(keys[0] if keys[0]=='Status' else 'n',ascending=keys[0]=='Status')
    heading(os_,label); table(os_,f,ofcols(keys),total=True,widths=False)
dm=dimframe(d,['Offer group'])
heading(os_,'All bookings: with and without an offer (includes offers that have since ended)','Offer group comes from the booking’s Offer Type, else from keywords in the offer name.')
table(os_,dm.sort_values('v_Y26',ascending=False),dimcols(['Offer group']),total=True,widths=False)
ex=m[(m.days>=0)&(m.days<=90)].sort_values(['days','qv'],ascending=[True,False])
heading(os_,f'Expiring within 90 days ({len(ex)} offers), earliest end of booking or travel window','Renew the ones with bookings; let the unused ones lapse or redesign them.')
ofl=[('Property','text','Property'),('City','text','City'),('Code','text','code'),('Offer name','text','name'),('Type','text','type'),('Ends','date','end'),('Days left','int','days'),('Book to','date','bt'),('Travel to','date','tt'),('Bookings 90d','int','qb'),('Value 90d','eur','qv'),('Bookings 2026','int','yb'),('Verdict','text','verdict'),('Contract owner','text','owner')]
table(os_,ex,ofl,widths=False)
os_.column_dimensions['A'].width=52; os_.column_dimensions['B'].width=20; os_.column_dimensions['D'].width=34
for i in [3]+list(range(5,31)): os_.column_dimensions[L(i)].width=13
od=sheet('Offer detail','Every live offer and its production (filterable)','One row per property + offer code.')
table(od,m.sort_values(['verdict','qv','pq'],ascending=[True,False,False]),[('Verdict','text','verdict'),('Property','text','Property'),('City','text','City'),('Country','text','Country'),('Code','text','code'),('Offer name','text','name'),('Type','text','type'),('Contract owner','text','owner'),('Book from','date','bf'),('Book to','date','bt'),('Travel from','date','tf'),('Travel to','date','tt'),('Booking expiry','text','bexp'),('Travel expiry','text','texp'),('Bookings L28','int','mb'),('Bookings 90d','int','qb'),('RN 90d','int','qrn'),('Value 90d','eur','qv'),('Bookings 2026','int','yb'),('Value 2026','eur','yv'),('All bkgs 2026','int','ga'),('Cancelled 2026','int','gc'),('Canc %','pct',ratio('Cancelled 2026','All bkgs 2026')),('Hotel bkgs 90d','int','pq'),('Offer share of hotel 90d','pct',ratio('Bookings 90d','Hotel bkgs 90d'))],filt=True)
od.freeze_panes='C5'
