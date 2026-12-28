BASE=f"Booking value = 'Cost' column (EUR). Daily Creations created {fd(DMIN)} to {fd(ASOF)} (UTC). "+("'Net' = confirmed bookings only (status filter)." if F_.get('status')=='Confirmed' else "'Net' = excludes cancelled; booked-out stays count as sales.")
def agg(df,keys,suf):
    n=df[df.net]
    g=df.groupby(keys,observed=True); gn=n.groupby(keys,observed=True)
    out=pd.DataFrame({'gb':g['Booking ID'].nunique(),'cb':df[df.canc].groupby(keys,observed=True)['Booking ID'].nunique(),
        'b':gn['Booking ID'].nunique(),'rooms':gn.size(),'rn':gn.rn.sum(),'v':gn.val.sum(),'lead':gn['Lead Time'].mean(),'los':gn.Nights.mean(),
        'cv':df[df.canc].groupby(keys,observed=True).val.sum(),'gv':g.val.sum()})
    out[['gb','cb','b','rooms','rn','v','cv','gv']]=out[['gb','cb','b','rooms','rn','v','cv','gv']].fillna(0)
    return out.add_suffix(suf)
def dimframe(df,keys,flags=('Y26','Y25','LW','PW','L4','P4')):
    parts=[agg(df[df[f]],keys,'_'+f) for f in flags]
    out=pd.concat(parts,axis=1)
    cnt=[c for c in out.columns if not c.startswith(('lead','los'))]
    out[cnt]=out[cnt].fillna(0)
    return out.reset_index()
def dimcols(keys):
    return [(k,'text',k) for k in keys]+[
     ('Bookings 2026','int','b_Y26'),('Bookings 2025','int','b_Y25'),('Bkg YoY','chg',chg('Bookings 2026','Bookings 2025')),
     ('Room nights 2026','int','rn_Y26'),('Room nights 2025','int','rn_Y25'),('RN YoY','chg',chg('Room nights 2026','Room nights 2025')),
     ('Value 2026','eur','v_Y26'),('Value 2025','eur','v_Y25'),('Value Δ YoY','deur',diff('Value 2026','Value 2025')),('Value YoY','chg',chg('Value 2026','Value 2025')),
     ('ADR 2026','eur',ratio('Value 2026','Room nights 2026')),('ADR 2025','eur',ratio('Value 2025','Room nights 2025')),
     ('Avg lead 2026 (days)','dec','lead_Y26'),('Avg lead 2025','dec','lead_Y25'),('Avg LOS 2026','dec','los_Y26'),('Avg LOS 2025','dec','los_Y25'),
     ('All bkgs 2026','int','gb_Y26'),('Cancelled 2026','int','cb_Y26'),('All bkgs 2025','int','gb_Y25'),('Cancelled 2025','int','cb_Y25'),
     ('Canc % 2026','pct',ratio('Cancelled 2026','All bkgs 2026')),('Canc % 2025','pct',ratio('Cancelled 2025','All bkgs 2025')),('Canc % Δ (pts)','pp',pdiff('Canc % 2026','Canc % 2025')),
     ('Value last week','eur','v_LW'),('Value prior week','eur','v_PW'),('WoW','chg',chg('Value last week','Value prior week')),
     ('Value last 4 wks','eur','v_L4'),('Value prior 4 wks','eur','v_P4'),('4-wk change','chg',chg('Value last 4 wks','Value prior 4 wks'))]
def dim_sheet(name,title,blocks):
    ws=sheet(name,title,BASE+" "+PERIOD_TXT+" "+WEEK_TXT)
    for label,keys,top,order in blocks:
        f=dimframe(d,keys)
        if order: f=f.set_index(keys[0]).reindex([o for o in order if o in set(f[keys[0]])]).reset_index()
        else: f=f.sort_values(['v_Y26','v_Y25'],ascending=False)
        extra=''
        if top and len(f)>top: extra=f' (top {top} of {len(f)} by 2026 net value)'; f=f.head(top)
        heading(ws,label+extra)
        table(ws,f,dimcols(keys),total=not top and len(keys)==1)
    ws.freeze_panes='B4'
    return ws

summary=wb.create_sheet('Summary')
# ---------- Trend
tr=sheet('Weekly trend','Weekly bookings: 2026 vs 2025 (by creation week, ISO)',BASE+" Calendar years. Recent weeks have had less time to cancel, so their net figures will fall.")
def wk(y):
    x=d[(d.iy==y)&(d.iw<=52)&(d.day<=ASOF)]
    return agg(x,['iw'],f'_{y%100}')
w=pd.concat([wk(YR),wk(PY)],axis=1).reindex(range(1,53)).fillna(0).rename_axis('iw').reset_index()
w['dates']=[f"{T.fromisocalendar(YR,int(i),1):%d %b}-{T.fromisocalendar(YR,int(i),7):%d %b}" for i in w.iw]
heading(tr,'Week by week (not cumulative)')
hr,last=table(tr,w,[('Week','int','iw'),('2026 dates','text','dates'),('Net value 2026','eur','v_26'),('Net value 2025','eur','v_25'),('Value YoY','chg',chg('Net value 2026','Net value 2025')),
 ('Value WoW 2026','chg','=""'),('Net RN 2026','int','rn_26'),('Net RN 2025','int','rn_25'),('RN YoY','chg',chg('Net RN 2026','Net RN 2025')),
 ('Net bkgs 2026','int','b_26'),('Net bkgs 2025','int','b_25'),('Gross value 2026','eur','gv_26'),('Gross value 2025','eur','gv_25'),('Gross YoY','chg',chg('Gross value 2026','Gross value 2025')),
 ('All bkgs 2026','int','gb_26'),('Cancelled 2026','int','cb_26'),('Canc % 2026','pct',ratio('Cancelled 2026','All bkgs 2026')),('All bkgs 2025','int','gb_25'),('Cancelled 2025','int','cb_25'),('Canc % 2025','pct',ratio('Cancelled 2025','All bkgs 2025'))])
for r in range(hr+2,last+1): tr.cell(r,6,f'=IF(N(C{r-1})=0,"n/a",C{r}/C{r-1}-1)')
tr.cell(hr+1,6,'n/a')
tr.column_dimensions['B'].width=16; tr.freeze_panes=f'C{hr+1}'
for n,(ttl,c1,c2) in enumerate([('Net booking value by creation week (€)',3,4),('Net room nights by creation week',7,8)]):
    ch=LineChart(); ch.title=ttl; ch.height=8; ch.width=28
    for c in (c1,c2): ch.add_data(Reference(tr,min_col=c,min_row=hr,max_row=last),titles_from_data=True)
    ch.set_categories(Reference(tr,min_col=1,min_row=hr+1,max_row=last))
    ch.series[0].graphicalProperties.line.solidFill=NAVY; ch.series[1].graphicalProperties.line.solidFill='E08A2E'
    for s in ch.series: s.smooth=False
    ch.roundedCorners=False; ch.legend.position='b'; ch.legend.overlay=False; ch.title.overlay=False; ch.x_axis.delete=False; ch.y_axis.delete=False
    tr.add_chart(ch,f'V{4+n*18}')
WEEK=(hr,last)
# ---------- Monthly
mo=sheet('Monthly','Month by month: booking month and check-in month',BASE)
for label,col,note in [('By BOOKING (creation) month','created',f'Both years run to {ASOF:%d %b}.'),('By CHECK-IN month (stays booked so far)','ci',f'The first months of the data are understated: bookings made before {fd(DMIN)} are not in the files.')]:
    parts=[]
    for y,s in [(YR,'_Y26'),(PY,'_Y25')]:
        x=d[(d[col].dt.year==y)]
        if col=='created': x=x[x.day<=(ASOF if y==YR else LYASOF)]
        parts.append(agg(x.assign(m=x[col].dt.month),['m'],s))
    f=pd.concat(parts,axis=1).reset_index(); f['Month']=[T(YR,int(m),1).strftime('%b') for m in f.m]
    heading(mo,label,note)
    hr,last=table(mo,f,dimcols(['Month'])[:13]+[c for c in dimcols(['Month'])[17:24]],total=True)
    ch=BarChart(); ch.title=label+', net value'; ch.height=7; ch.width=22
    for c in (8,9): ch.add_data(Reference(mo,min_col=c,min_row=hr,max_row=last),titles_from_data=True)
    ch.set_categories(Reference(mo,min_col=1,min_row=hr+1,max_row=last))
    ch.series[0].graphicalProperties.solidFill=NAVY; ch.series[1].graphicalProperties.solidFill='E08A2E'
    ch.roundedCorners=False; ch.legend.position='b'; ch.legend.overlay=False; ch.title.overlay=False; ch.x_axis.delete=False; ch.y_axis.delete=False
    mo.add_chart(ch,f'X{hr}')
    mo.row=max(mo.row,hr+17)
# ---------- Best / worst
bw=sheet('Best & worst','Where we are doing better and worse',BASE+" Ranked by € change in net booking value.")
for dim,n in [('Country',None),('Master City',10),('Property',20),('Source Market',12),('Client Name',15),('Chain',12)]:
    f=dimframe(d,[dim])
    for lab,a_,b_,an,bn in [('YoY (2026 vs 2025)','v_Y26','v_Y25','2026','2025'),('Last 4 weeks vs prior 4','v_L4','v_P4','Last 4 wks','Prior 4 wks'),(f'WoW ({span(W0,W1)} vs {span(P0,P1)})','v_LW','v_PW','Last week','Prior week')]:
        if n is None and lab!='YoY (2026 vs 2025)': continue
        g=f.assign(delta=f[a_]-f[b_])
        for side,asc in [('Gainers',False),('Decliners',True)]:
            if n is None and side=='Decliners': continue
            s=g[(g.delta<0) if asc else (g.delta>0)] if n else g
            s=s.sort_values('delta',ascending=asc).head(n or 20)
            if not len(s): continue
            heading(bw,f'{dim}, {side if n else "all"}, {lab}')
            table(bw,s,[(dim,'text',dim),(an,'eur',a_),(bn,'eur',b_),('Change €','deur',diff(an,bn)),('Change %','chg',chg(an,bn))],widths=False)
bw.column_dimensions['A'].width=52
for c in 'BCDE': bw.column_dimensions[c].width=15
# ---------- dimensions
dim_sheet('Geography','Sales by geography',[('Country',['Country'],None,None),('Master City',['Master City'],40,None),('City',['Country','City'],60,None)])
dim_sheet('Properties','Sales by property and chain',[('Property',['Property','Master City'],300,None),('Chain',['Chain'],60,None),('Rating',['Rating'],None,None)])
dim_sheet('Source markets','Sales by guest source market',[('Source market',['Source Market'],60,None),('Source market × destination country',['Source Market','Country'],60,None)])
dim_sheet('Clients & channels','Sales by client and distribution',[('Channel',['Channel'],None,None),('Distribution type',['Distribution Type'],None,None),('Client',['Client Name'],60,None),('Client country',['Client Country'],30,None),('Market office',['Market Office'],None,None),('Contract type',['Contract'],None,None),('Contract owner',['Contract Owner'],None,None)])
LB=['0 (same day)','1-3','4-7','8-14','15-30','31-60','61-90','91-180','181+']; LO=['1','2','3','4','5-7','8-14','15+']
dim_sheet('Lead time & LOS','When guests book and how long they stay',[('Lead time (days before check-in)',['Lead bucket'],None,LB),('Length of stay (nights)',['LOS bucket'],None,LO),('Lead time × source market',['Source Market','Lead bucket'],60,None),('Length of stay × source market',['Source Market','LOS bucket'],60,None)])
dim_sheet('Meal plan & mix','Meal plan, refundability and guest mix',[('Meal basis',['Meal Basis'],None,None),('Refundability',['Refundability'],None,None),('Party composition',['Passengers'],15,None),('Meal basis × source market',['Source Market','Meal Basis'],40,None),('Rooms per booking',['Rooms in booking'],None,None)])
# ---------- Pick-up
pk=sheet('Pick-up','Pick-up: how future stays are filling',f"Stay month = check-in month. Last year's columns use the same cut-off one year earlier (created up to {fd(LYASOF)}, stays 12 months earlier).")
x=d.assign(sm=d.ci.dt.to_period('M'))
months=pd.period_range(FUT0,periods=12,freq='M')
def bym(q,suf):
    return agg(q,['sm'],suf)
now=bym(x[x.created.dt.normalize()<=ASOF],'_n'); ly=bym(x[x.day<=LYASOF],'_l'); fin=bym(x,'_f')
rows=[]
for m in months:
    l=m-12; r={'Stay month':m.strftime('%b %Y')}
    for k in ['gb','gv','rn','v','b']:
        r[k+'_n']=now[k+'_n'].get(m,0); r[k+'_l']=ly[k+'_l'].get(l,0)
    r['grn_n']=x[(x.sm==m)].rn.sum(); r['grn_l']=x[(x.sm==l)&(x.day<=LYASOF)].rn.sum()
    r['finv']=fin['v_f'].get(l,0); r['finrn']=fin['rn_f'].get(l,0); rows.append(r)
p=pd.DataFrame(rows)
heading(pk,'1. On the books for the next 12 stay months vs same point last year',f'Gross (all bookings created, incl. later cancellations) is the like-for-like comparison: the files hold no cancellation date, so last year’s net position on {fd(LYASOF)} cannot be rebuilt. "Final net" is where the same month a year earlier ended (or stands) after cancellations.')
hr,last=table(pk,p,[('Stay month','text','Stay month'),('Gross bkgs now','int','gb_n'),('Gross bkgs LY','int','gb_l'),('Bkgs pace','chg',chg('Gross bkgs now','Gross bkgs LY')),
 ('Gross RN now','int','grn_n'),('Gross RN LY','int','grn_l'),('RN pace','chg',chg('Gross RN now','Gross RN LY')),
 ('Gross value now','eur','gv_n'),('Gross value LY','eur','gv_l'),('Value pace','chg',chg('Gross value now','Gross value LY')),
 ('Net RN now','int','rn_n'),('Net value now','eur','v_n'),('2026 final net RN','int','finrn'),('2026 final net value','eur','finv'),('Net value vs 2026 final','pct',ratio('Net value now','2026 final net value'))],total=True)
ch=BarChart(); ch.title='Gross value on the books vs same point last year'; ch.height=8; ch.width=24
for c in (8,9): ch.add_data(Reference(pk,min_col=c,min_row=hr,max_row=last),titles_from_data=True)
ch.set_categories(Reference(pk,min_col=1,min_row=hr+1,max_row=last))
ch.series[0].graphicalProperties.solidFill=NAVY; ch.series[1].graphicalProperties.solidFill='E08A2E'
ch.roundedCorners=False; ch.legend.position='b'; ch.legend.overlay=False; ch.title.overlay=False; ch.x_axis.delete=False; ch.y_axis.delete=False
pk.add_chart(ch,'R4')
def pickblock(title,note,windows,labels):
    heading(pk,title,note)
    base=pd.period_range(FUT0-1,periods=13,freq='M')
    rows=[]
    for m in list(base)+['later']:
        r={'Stay month':(base[-1]+1).strftime('%b %Y')+' onwards' if m=='later' else m.strftime('%b %Y')}
        for i,(flag,shift) in enumerate(windows):
            q=x[x[flag]]
            q=q[q.sm>(base[-1]-shift)] if m=='later' else q[q.sm==(m-shift)]
            r[f'b{i}']=q['Booking ID'].nunique(); r[f'r{i}']=q.rn.sum(); r[f'v{i}']=q.val.sum()
        rows.append(r)
    A,B,C=labels
    cols=[('Stay month','text','Stay month')]
    for pre,k,kind in [('Bkgs','b','int'),('RN','r','int'),('Value','v','eur')]:
        cols+=[(f'{pre} {A}',kind,k+'0'),(f'{pre} {B}',kind,k+'1'),(f'{pre} {C}',kind,k+'2'),(f'{pre} vs {B}','chg',chg(f'{pre} {A}',f'{pre} {B}')),(f'{pre} vs {C}','chg',chg(f'{pre} {A}',f'{pre} {C}'))]
    table(pk,pd.DataFrame(rows),cols,total=True,widths=False)
pickblock('2. Last 7 days of pick-up by stay month',f'Gross new bookings. Last week = {span(W0,W1)}; prior = {span(P0,P1)}; LY = {span(LW0,LW1)} (stay month 12 months earlier).',[('LW',0),('PW',0),('LYW',12)],('last wk','prior wk','LY wk'))
pickblock('3. Last 28 days of pick-up by stay month',f'Gross new bookings. {span(Q0_,Q1_)} vs {span(R0_,R1_)} vs the same 28 days last year.',[('L4',0),('P4',0),('LY4',12)],('L28','P28','LY'))
for dim,top in [('Country',None),('Master City',20),('Source Market',20),('Property',40)]:
    q=x[(x.sm>=months[0])&(x.sm<=months[2])&(x.day<=ASOF)]
    l=x[(x.sm>=months[0]-12)&(x.sm<=months[2]-12)&(x.day<=LYASOF)]
    f=pd.concat([q.groupby(dim).agg(rn=('rn','sum'),v=('val','sum')),l.groupby(dim).agg(rnl=('rn','sum'),vl=('val','sum')),x[x.LW&(x.ci>=TODAY)].groupby(dim).val.sum().rename('lw'),x[x.PW&(x.ci>=TODAY)].groupby(dim).val.sum().rename('pw')],axis=1).fillna(0).rename_axis(dim).reset_index()
    f=f.sort_values('v',ascending=False).head(top or 99)
    heading(pk,f'4. Stays {months[0].strftime('%b %Y')} to {months[2].strftime('%b %Y')} by {dim.lower()} (gross, same point last year)'+(f', top {top}' if top else ''))
    table(pk,f,[(dim,'text',dim),('RN next 3m','int','rn'),('RN LY 3m','int','rnl'),('RN pace','chg',chg('RN next 3m','RN LY 3m')),('Value next 3m','eur','v'),('Value LY 3m','eur','vl'),('Value pace','chg',chg('Value next 3m','Value LY 3m')),('Future-stay value last wk','eur','lw'),('Prior wk','eur','pw'),('WoW','chg',chg('Future-stay value last wk','Prior wk'))],widths=False)
pk.column_dimensions['A'].width=40
for i in range(2,17): pk.column_dimensions[L(i)].width=13
# ---------- Cancellations
cx=sheet('Cancellations','Where cancellations happen',"Cancellation % = cancelled bookings / all bookings created in the period (the status filter is not applied here). 'Departed' = already checked out at the same point of each period, so the outcome is final. No cancellation date is in the files. "+PERIOD_TXT+' '+WEEK_TXT)
y26=d[d.Y26]; y25=d[d.Y25]
dep26=y26[y26.co<=ASOF]; dep25=y25[y25.co<=ASOF-OFFSET_AB]
def cxf(keys):
    def g(q,s):
        c=q[q.canc]
        return pd.DataFrame({'n'+s:q.groupby(keys)['Booking ID'].nunique(),'c'+s:c.groupby(keys)['Booking ID'].nunique(),'gv'+s:q.groupby(keys).val.sum(),'cv'+s:c.groupby(keys).val.sum()})
    f=pd.concat([g(y26,'26'),g(y25,'25'),g(dep26,'d26'),g(dep25,'d25'),g(d[d.LW],'w'),g(d[d.PW],'p')],axis=1).fillna(0).reset_index()
    return f
def cxcols(keys):
    return [(k,'text',k) for k in keys]+[('All bkgs 2026','int','n26'),('Cancelled 2026','int','c26'),('Canc % 2026','pct',ratio('Cancelled 2026','All bkgs 2026')),
    ('All bkgs 2025','int','n25'),('Cancelled 2025','int','c25'),('Canc % 2025','pct',ratio('Cancelled 2025','All bkgs 2025')),('Canc Δ (pts)','pp',pdiff('Canc % 2026','Canc % 2025')),
    ('Cancelled value 2026','eur','cv26'),('Gross value 2026','eur','gv26'),('Value canc % 2026','pct',ratio('Cancelled value 2026','Gross value 2026')),
    ('Departed bkgs 26','int','nd26'),('Departed canc 26','int','cd26'),('Departed canc % 26','pct',ratio('Departed canc 26','Departed bkgs 26')),
    ('Departed bkgs 25','int','nd25'),('Departed canc 25','int','cd25'),('Departed canc % 25','pct',ratio('Departed canc 25','Departed bkgs 25')),('Canc departed Δ','pp',pdiff('Departed canc % 26','Departed canc % 25')),
    ('All last wk','int','nw'),('Canc last wk','int','cw'),('Canc % last wk','pct',ratio('Canc last wk','All last wk')),('All prior wk','int','np'),('Canc prior wk','int','cp'),('Canc % prior wk','pct',ratio('Canc prior wk','All prior wk'))]
CX={}
for label,keys,top,order in [('Country',['Country'],None,None),('Master City',['Master City'],30,None),('Property',['Property','Master City'],60,None),('Client',['Client Name'],40,None),('Distribution type',['Distribution Type'],None,None),('Source market',['Source Market'],30,None),
  ('Lead time',['Lead bucket'],None,LB),('Length of stay',['LOS bucket'],None,LO),('Refundability',['Refundability'],None,None),('Meal basis',['Meal Basis'],None,None),('Contract type',['Contract'],None,None),('Rating',['Rating'],None,None),('Offer group',['Offer group'],None,None),('Rooms per booking',['Rooms in booking'],None,None)]:
    f=cxf(keys); CX[keys[0]]=f
    if order: f=f.set_index(keys[0]).reindex([o for o in order if o in set(f[keys[0]])]).reset_index()
    else: f=f.sort_values('cv26',ascending=False)
    if top: f=f.head(top)
    heading(cx,label+(f', top {top} by cancelled value 2026' if top else ''))
    table(cx,f,cxcols(keys),total=not top and len(keys)==1)
cx.freeze_panes='B4'
# ---------- Rebooking
def norm(s):
    s=str(s).lower().strip(); s=re.sub(r'^(mr|mrs|ms|miss|mx|dr|mstr)\b\.?\s*','',s); return re.sub(r'\s+',' ',s)
# chains are built from every booking at the selected hotels; a case is kept when its latest booking matches the filters
base_=full[full.Property.isin(set(d.Property))]
base_=base_.assign(guest=base_['Lead Name'].fillna('').map(norm))
base_=base_[base_.duplicated(['Property','ci','co','Passengers','guest'],keep=False)]
bk=base_.groupby(['Property','ci','co','Passengers','guest','Booking ID'],as_index=False).agg(created=('created','first'),val=('val','sum'),rooms=('val','size'),canc=('canc','all'),client=('Client Name','first'),src=('Source Market','first'),city=('Master City','first'),country=('Country','first'),dist=('Distribution Type','first'),lead=('Lead Time','first'),nights=('Nights','first'),name=('Lead Name','first'),nr=('Refundability','first'),meal=('Meal Basis','first'),bad=('flag_out','any'))
bk=bk[(bk.guest!='')&~bk.bad.astype(bool)].sort_values('created')
keep_ids=set(d['Booking ID'])
cases=[]
for key,g in bk.groupby(['Property','ci','co','Passengers','guest','rooms'],sort=False):
    if len(g)<2 or g['Booking ID'].iloc[-1] not in keep_ids: continue
    f,l=g.iloc[0],g.iloc[-1]
    if not (g.canc.iloc[:-1].all() and f.val>0 and l.val>0 and l.val<f.val-0.005): continue
    cases.append(dict(Property=key[0],City=l.city,Country=l.country,CheckIn=key[1],CheckOut=key[2],Pax=key[3],Guest=l['name'],Rooms=key[5],Bookings=len(g),
      FirstID=f['Booking ID'],FirstDate=f.created,FirstClient=f.client,FirstValue=f.val,LastID=l['Booking ID'],LastDate=l.created,LastClient=l.client,LastValue=l.val,
      LastStatus='Cancelled' if l.canc else 'Active',Drop=f.val-l.val,CancLoss=l.val if l.canc else 0.0,Source=l.src,Dist=l.dist,Refund=f.nr,Meal=l.meal,Lead=f.lead,
      Gap=(l.created-f.created).total_seconds()/86400,Year=str(l.created.year),Switch='Different client' if f.client!=l.client else 'Same client',IDs=', '.join(g['Booking ID'])))
rb=pd.DataFrame(cases,columns=['Property','City','Country','CheckIn','CheckOut','Pax','Guest','Rooms','Bookings','FirstID','FirstDate','FirstClient','FirstValue','LastID','LastDate','LastClient','LastValue','LastStatus','Drop','CancLoss','Source','Dist','Refund','Meal','Lead','Gap','Year','Switch','IDs'])
for c_ in ['FirstDate','LastDate','CheckIn','CheckOut']: rb[c_]=pd.to_datetime(rb[c_])
for c_ in ['FirstValue','LastValue','Drop','CancLoss','Lead','Gap','Rooms','Bookings']: rb[c_]=rb[c_].astype(float)
rb['Total']=rb.Drop+rb.CancLoss
rs=sheet('Rebooking','Rebookings at a cheaper price',"Rule: same property, check-in, check-out, passengers, lead guest name and number of rooms; latest booking cheaper than the first; every earlier booking cancelled. Total loss = (first value − latest value) + latest value if it was cancelled too. Cases are dated by the latest booking; its client, owner and contract must match the filters. "+PERIOD_TXT)
rbd=(rb.CheckIn if BASIS=='ci' else rb.LastDate).dt.normalize()
rb['inA']=rbd.between(A0,A1); rb['inB']=rbd.between(B0,B1)
ld=rb.LastDate.dt.normalize(); rb['wk']=np.where(ld.between(W0,W1),'LW',np.where(ld.between(P0,P1),'PW',''))
def rbf(keys):
    def g(q,s): return q.groupby(keys).agg(**{'n'+s:('Total','size'),'first'+s:('FirstValue','sum'),'drop'+s:('Drop','sum'),'cl'+s:('CancLoss','sum'),'t'+s:('Total','sum')})
    return pd.concat([g(rb[rb.inA],'26'),g(rb[rb.inB],'25'),g(rb[rb.wk=='LW'],'w'),g(rb[rb.wk=='PW'],'p')],axis=1).fillna(0).reset_index()
def rbcols(keys): return [(k,'text',k) for k in keys]+[('Cases 2026','int','n26'),('First-booking value 26','eur','first26'),('Price drop 26','eur','drop26'),('Final-cancel loss 26','eur','cl26'),('Total loss 26','eur','t26'),('Cases 2025','int','n25'),('Price drop 25','eur','drop25'),('Final-cancel loss 25','eur','cl25'),('Total loss 25','eur','t25'),('Cases YoY','chg',chg('Cases 2026','Cases 2025')),('Loss YoY','chg',chg('Total loss 26','Total loss 25')),('Cases last wk','int','nw'),('Cases prior wk','int','np'),('Loss last wk','eur','tw'),('Loss prior wk','eur','tp'),('Loss WoW','chg',chg('Loss last wk','Loss prior wk'))]
rb['All']='All rebookings'; rb['Month']=rb.LastDate.dt.strftime('%m %b')
rb['Gap bucket']=pd.cut(rb.Gap,[-1,1/24,1,7,30,90,10**5],labels=['a) within 1 hour','b) 1-24 hours','c) 1-7 days','d) 8-30 days','e) 31-90 days','f) 90+ days']).astype(str)
rb['Lead bucket (first)']=pd.cut(rb.Lead,[-1,0,3,7,14,30,60,90,180,10**6],labels=['a) same day','b) 1-3','c) 4-7','d) 8-14','e) 15-30','f) 31-60','g) 61-90','h) 91-180','i) 181+']).astype(str)
rb['Final status']=np.where(rb.LastStatus=='Cancelled','Final booking cancelled','Final booking kept')
rb['Client path']=rb.FirstClient+'  →  '+rb.LastClient
for label,keys,top,sortk in [('Totals',['All'],None,None),('Final booking outcome',['Final status'],None,None),('By month of latest booking',['Month'],None,'Month'),('Client switch',['Switch'],None,None),('Country',['Country'],None,None),('City',['City'],25,None),('Property',['Property','City'],40,None),('Client of latest booking',['LastClient'],30,None),('Client of first booking',['FirstClient'],30,None),('Client path: first → latest',['Client path'],30,None),('Source market',['Source'],25,None),('Distribution type',['Dist'],None,None),('Time between first and latest booking',['Gap bucket'],None,'Gap bucket'),('Lead time of first booking',['Lead bucket (first)'],None,'Lead bucket (first)'),('Refundability of first booking',['Refund'],None,None)]:
    f=rbf(keys); f=f.sort_values(sortk) if sortk else f.sort_values('t26',ascending=False)
    if top: f=f.head(top)
    heading(rs,label+(f', top {top} by 2026 loss' if top else ''))
    table(rs,f,rbcols(keys),widths=False)
rs.column_dimensions['A'].width=55
for i in range(2,19): rs.column_dimensions[L(i)].width=14
rl=sheet('Rebooking cases','Every rebooking case (filterable)','Sorted by total loss. Same rule as the Rebooking tab; includes all dates in the files.')
table(rl,rb.sort_values('Total',ascending=False),[('Year','text','Year'),('Property','text','Property'),('City','text','City'),('Check-in','date','CheckIn'),('Check-out','date','CheckOut'),('Guest','text','Guest'),('Passengers','text','Pax'),('Rooms','int','Rooms'),('Bookings in chain','int','Bookings'),('First booking ID','text','FirstID'),('First created','date','FirstDate'),('First client','text','FirstClient'),('First value','eur','FirstValue'),('Latest booking ID','text','LastID'),('Latest created','date','LastDate'),('Latest client','text','LastClient'),('Latest value','eur','LastValue'),('Latest status','text','LastStatus'),('Price drop','eur',diff('First value','Latest value')),('Final-cancel loss','eur','=IF({Latest status}="Cancelled",{Latest value},0)'),('Total loss','eur','={Price drop}+{Final-cancel loss}'),('All booking IDs','text','IDs')],filt=True)
rl.freeze_panes='C5'
# ---------- Multi-room
mr=d.groupby('Booking ID').agg(rooms=('val','size'),codes=('Room Code','nunique'),pax=('Passengers','nunique'),rates=('Rate Plan','nunique'),val=('val','sum'),rn=('rn','sum'),canc=('canc','all'),net=('net','any'),created=('created','first'),Y26=('Y26','first'),Y25=('Y25','first'),LW=('LW','first'),PW=('PW','first'),Property=('Property','first'),City=('Master City','first'),Country=('Country','first'),client=('Client Name','first'),src=('Source Market','first'),dist=('Distribution Type','first'),lead=('Lead Time','first'),nights=('Nights','first'))
mr['Composition']=np.where(mr.rooms==1,'Single room',np.where(mr.codes==1,'Multi-room, same room type','Multi-room, different room types'))
mr['Detail']=mr.rooms.astype(str)+' rooms · '+np.where(mr.codes==1,'same type','mixed types')+' · '+np.where(mr.pax==1,'same occupancy','different occupancy')
ms=sheet('Multi-room','Multi-room bookings (one Booking ID, several rooms)',"Room type = 'Room Code'. Value and room nights are summed over all rooms. "+PERIOD_TXT)
def mf(q,keys):
    def g(x,s):
        n=x[x.net]
        return pd.DataFrame({'a'+s:x.groupby(keys).size(),'c'+s:x[x.canc].groupby(keys).size(),'n'+s:n.groupby(keys).size(),'rm'+s:n.groupby(keys).rooms.sum(),'rn'+s:n.groupby(keys).rn.sum(),'v'+s:n.groupby(keys).val.sum(),'lead'+s:x.groupby(keys).lead.mean(),'los'+s:x.groupby(keys).nights.mean()})
    f=pd.concat([g(q[q.Y26],'26'),g(q[q.Y25],'25'),g(q[q.LW],'w'),g(q[q.PW],'p')],axis=1)
    cnt=[c for c in f if not c.startswith(('lead','los'))]; f[cnt]=f[cnt].fillna(0); return f.reset_index()
def mcols(keys): return [(k,'text',k) for k in keys]+[('Net bkgs 2026','int','n26'),('Net bkgs 2025','int','n25'),('Bkg YoY','chg',chg('Net bkgs 2026','Net bkgs 2025')),('Rooms 2026','int','rm26'),('Value 2026','eur','v26'),('Value 2025','eur','v25'),('Value YoY','chg',chg('Value 2026','Value 2025')),('Value per bkg 26','eur',ratio('Value 2026','Net bkgs 2026')),('RN 2026','int','rn26'),('ADR 2026','eur',ratio('Value 2026','RN 2026')),('Avg lead 26','dec','lead26'),('Avg nights 26','dec','los26'),('All bkgs 26','int','a26'),('Cancelled 26','int','c26'),('Canc % 26','pct',ratio('Cancelled 26','All bkgs 26')),('All bkgs 25','int','a25'),('Cancelled 25','int','c25'),('Canc % 25','pct',ratio('Cancelled 25','All bkgs 25')),('Value last wk','eur','vw'),('Value prior wk','eur','vp'),('WoW','chg',chg('Value last wk','Value prior wk'))]
multi=mr[mr.rooms>1]
for label,q,keys,top in [('Single vs multi-room',mr,['Composition'],None),('Multi-room composition in detail',multi,['Detail'],None),('Country × composition',multi,['Country','Composition'],None),('City',multi,['City'],20),('Property',multi,['Property','City'],40),('Client',multi,['client'],30),('Source market',multi,['src'],25),('Distribution type',multi,['dist'],None),('Source market × composition',multi,['src','Composition'],30)]:
    f=mf(q,keys).sort_values('v26',ascending=False)
    if top: f=f.head(top)
    heading(ms,label+(f', top {top} by 2026 value' if top else ''))
    table(ms,f,mcols(keys),total=(label=='Single vs multi-room'),widths=False)
codes=d[d['Booking ID'].isin(multi.index[multi.codes>1])&d.Y26&d.net].groupby('Booking ID').apply(lambda g:(g.Property.iloc[0],' + '.join(sorted(g['Room Code'].astype(str)))))
if len(codes):
    cc=pd.Series(codes.values).value_counts().head(30).reset_index(); cc.columns=['k','n']; cc['Property']=cc.k.str[0]; cc['combo']=cc.k.str[1]
    heading(ms,'Most frequent mixed room-type combinations 2026 (net bookings)'); table(ms,cc,[('Property','text','Property'),('Room codes','text','combo'),('Bookings','int','n')],widths=False)
ms.column_dimensions['A'].width=52; ms.column_dimensions['B'].width=24
for i in range(3,24): ms.column_dimensions[L(i)].width=13
for part,have,names in [('allot.py',len(a),['Allotment','Allotment properties','Allotment calendar']),('offers.py',len(ofr),['Offers','Offer detail']),('plans.py',len(rp),['Rate plans'])]:
    if have:
        with open(engine.HERE+'/'+part,encoding='utf-8') as fh: exec(compile(fh.read(),part,'exec'))
    else:
        for n_ in names: sheet(n_,n_,'No rows in this report match the filters: '+FILTER_TXT)
