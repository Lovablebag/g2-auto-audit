# ---------- Allotment
a['closed']=a['Full Closure'].eq('Yes')
start=a.Date.min()
# one row per property-date (several contracts summed)
pdx=a.groupby(['Country','Master City','Property','Date'],as_index=False).agg(av=('Available','sum'),sold=('Sold','sum'),closed=('closed','all'),contracts=('Contract UUID','nunique'))
pdx.loc[pdx.closed,'av']=0
pdx['zero']=(pdx.av<=0)&~pdx.closed
# stay-date demand from bookings
act=full[full.net&(full.co>start)&full.Property.isin(set(a.Property))]
rep=act.loc[act.index.repeat(act.Nights)].copy()
rep['stay']=rep.ci+pd.to_timedelta(rep.groupby(level=0).cumcount(),unit='D')
rep=rep[rep.stay>=start]
dem=rep.groupby(['Property','stay']).size().rename('otb')
dem28=rep[rep.L4].groupby(['Property','stay']).size().rename('p28')
pdx=pdx.join(dem,on=['Property','Date']).join(dem28,on=['Property','Date']).fillna({'otb':0,'p28':0})
al=sheet('Allotment','Allotment outlook, next 90 days',f"Availability reports, stay dates {span(a.Date.min(),a.Date.max())} ({', '.join(sorted(a.Country.astype(str).unique()))}). The client filter does not apply to allotment. 'Available' is read as rooms still open; sell-through = Sold ÷ (Sold + Available). Contracts of one property are summed. 'Booked RN' = net room nights in the sales files for those stay dates.")
HZ=[('Next 7 days',7),('Next 14 days',14),('Next 30 days',30),('Next 60 days',60),('Next 90 days',90)]
def alf(keys,q):
    return q.groupby(keys).agg(props=('Property','nunique'),pdays=('Date','size'),av=('av','sum'),sold=('sold','sum'),zero=('zero','sum'),closed=('closed','sum'),otb=('otb','sum'),p28=('p28','sum')).reset_index()
def alcols(keys): return [(k,'text',k) for k in keys]+[('Properties','int','props'),('Property-days','int','pdays'),('Available room-nights','int','av'),('Sold (allotment)','int','sold'),('Sell-through','pct','=IF({Sold (allotment)}+{Available room-nights}=0,"",{Sold (allotment)}/({Sold (allotment)}+{Available room-nights}))'),('Zero-availability days','int','zero'),('% zero avail','pct',ratio('Zero-availability days','Property-days')),('Closed days','int','closed'),('% closed','pct',ratio('Closed days','Property-days')),('Booked RN (all sales)','int','otb'),('of which booked last 28d','int','p28')]
for lab,n in HZ: pdx[lab]=pdx.Date<start+pd.Timedelta(days=n)
hz=pd.concat([alf(['Country'],pdx[pdx[lab]]).assign(H=lab) for lab,n in HZ])
heading(al,'By horizon and country'); table(al,hz,[('Horizon','text','H')]+alcols(['Country']),widths=False)
for label,keys,n,top in [('Master city, next 30 days',['Master City'],30,30),('Master city, next 90 days',['Master City'],90,30)]:
    f=alf(keys,pdx[pdx.Date<start+pd.Timedelta(days=n)]).sort_values('otb',ascending=False).head(top)
    heading(al,label+' (top by booked room nights)'); table(al,f,alcols(keys),widths=False)
def status(r):
    if r.pdays==r.closed: return '1. Fully closed'
    z=(r.zero+r.closed)/r.pdays
    if r.p28>=10 and z>=0.5: return '2. URGENT: selling, no availability on half the dates or more'
    if r.p28>=10 and z>=0.2: return '3. Replenish: selling, gaps in availability'
    if r.otb==0 and r.av>0: return '5. Open allotment, nothing booked'
    if z>=0.5: return '4. Mostly closed / sold out, low recent demand'
    return '6. OK'
acts={}
for lab,n in [('Next 14 days',14),('Next 30 days',30),('Next 90 days',90)]:
    f=alf(['Property','Master City','Country'],pdx[pdx.Date<start+pd.Timedelta(days=n)])
    f['status']=[status(r) for r in f.itertuples()]; f=f.sort_values(['status','p28','otb'],ascending=[True,False,False]); acts[n]=f
for n in (30,):
    f=acts[n]; s=f.status.value_counts().sort_index().rename_axis('Status').reset_index(name='n')
    heading(al,f'Property action status, next {n} days','Rules: "selling" = at least 10 room nights booked in the last 28 days for these dates; detail on the Allotment properties tab.')
    table(al,s,[('Status','text','Status'),('Properties','int','n')],widths=False)
al.column_dimensions['A'].width=56
for i in range(2,14): al.column_dimensions[L(i)].width=14
ap=sheet('Allotment properties','Allotment by property (filter on Status)','Same definitions as the Allotment tab.')
for n in (14,30,90):
    heading(ap,f'Next {n} days'); table(ap,acts[n],[('Status','text','status'),('Property','text','Property'),('City','text','Master City'),('Country','text','Country')]+alcols([])[0:],filt=(n==14))
ap.column_dimensions['A'].width=54; ap.column_dimensions['B'].width=48
# calendar
cal=sheet('Allotment calendar','Next 30 days: rooms available per date, 60 highest-demand properties',"Cell = rooms still available; C = fully closed; red = 0 rooms, amber = 1-3. Blank = no record.")
dates=sorted(pdx.Date.unique())[:30]
top=pdx[pdx.Date.isin(dates)].groupby('Property').agg(o=('otb','sum'),p=('p28','sum')).sort_values(['p','o'],ascending=False).head(60)
piv=pdx[pdx.Date.isin(dates)&pdx.Property.isin(top.index)]
piv=piv.assign(cell=[('C' if c else int(v)) for c,v in zip(piv.closed,piv.av)]).pivot_table(index='Property',columns='Date',values='cell',aggfunc='first').reindex(top.index).reset_index()
keys=[c for c in piv.columns if c!='Property']; names=[pd.Timestamp(c).strftime('%d-%b') for c in keys]
piv.columns=['Property']+names; piv['rn']=top.o.values; piv['p28']=top.p.values
hr,last=table(cal,piv,[('Property','text','Property'),('Booked RN 30d','int','rn'),('Booked last 28d','int','p28')]+[(n,'int',n) for n in names])
for i in range(4,4+len(names)): cal.column_dimensions[L(i)].width=6.5
cal.column_dimensions['A'].width=50
rng=f'D{hr+1}:{L(3+len(names))}{last}'
cal.conditional_formatting.add(rng,FormulaRule(formula=[f'D{hr+1}="C"'],fill=PatternFill('solid',bgColor='BFC5CC'),stopIfTrue=True))
cal.conditional_formatting.add(rng,FormulaRule(formula=[f'AND(ISNUMBER(D{hr+1}),D{hr+1}<=0)'],fill=PatternFill('solid',bgColor='F4B6B0'),stopIfTrue=True))
cal.conditional_formatting.add(rng,FormulaRule(formula=[f'AND(ISNUMBER(D{hr+1}),D{hr+1}<=3)'],fill=PatternFill('solid',bgColor='FFE3A3')))
for row in cal.iter_rows(min_row=hr+1,max_row=last,min_col=4,max_col=3+len(names)):
    for c_ in row: c_.alignment=Alignment(horizontal='center')
cal.freeze_panes=f'D{hr+1}'
dt=pdx.groupby('Date').agg(props=('Property','size'),av=('av','sum'),sold=('sold','sum'),zero=('zero','sum'),closed=('closed','sum'),otb=('otb','sum'),p28=('p28','sum')).reset_index()
al.row+=1; heading(al,'Date by date (all properties)')
table(al,dt,[('Date','date','Date'),('Properties','int','props'),('Available rooms','int','av'),('Sold (allotment)','int','sold'),('Zero-availability props','int','zero'),('Closed props','int','closed'),('Booked RN (all sales)','int','otb'),('booked last 28d','int','p28')],widths=False)
