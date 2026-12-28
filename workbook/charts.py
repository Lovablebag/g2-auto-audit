from openpyxl.chart import LineChart,BarChart,PieChart,Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.marker import Marker
from openpyxl.chart.series import DataPoint
from openpyxl.formatting.rule import ColorScaleRule
PAL=['1F3A5F','E08A2E','3B82C4','7BAE5A','C0504D','8E6BB0','4FB3A9','D4B13F','9AA5B1','8AB8F7','B5651D','5C7A29']
def finish(ch,h=7.5,w=20,legend='b'):
    ch.height=h; ch.width=w; ch.roundedCorners=False
    if ch.title is not None: ch.title.overlay=False
    if legend: ch.legend.position=legend; ch.legend.overlay=False
    else: ch.legend=None
    if hasattr(ch,'x_axis') and not isinstance(ch,PieChart):
        ch.x_axis.delete=False; ch.y_axis.delete=False
def color_line(s,c,width=22000,marker=False):
    s.graphicalProperties.line.solidFill=c; s.graphicalProperties.line.width=width; s.smooth=False
    if marker: s.marker=Marker(symbol='circle',size=4); s.marker.graphicalProperties.solidFill=c; s.marker.graphicalProperties.line.solidFill=c
def put(ws,row,col,df,fmts):
    for j,h in enumerate(df.columns):
        c=ws.cell(row,col+j,_rl(ws,str(h))); c.font=Font(name=F,size=9,bold=True,color='FFFFFF'); c.fill=HF; c.alignment=Alignment(wrap_text=True,horizontal='center')
    for i,rec in enumerate(df.itertuples(index=False),1):
        for j,v in enumerate(rec):
            if isinstance(v,np.generic): v=v.item()
            if not isinstance(v,str) and v is not None and pd.isna(v): v=None
            c=ws.cell(row+i,col+j,v); c.font=Font(name=F,size=9); c.border=Border(bottom=thin)
            if j: c.number_format=FMT[fmts[j-1] if isinstance(fmts,list) else fmts]
    return row+len(df)
def make(ws,kind,title,r0,r1,cols,y_title=None,stacked=False,horizontal=False,colors=None):
    """data table header at r0, rows to r1, category col A, series in cols"""
    cats=Reference(ws,min_col=1,min_row=r0+1,max_row=r1)
    title=_rl(ws,title)
    if kind=='pie':
        ch=PieChart(); ch.title=title
        ch.add_data(Reference(ws,min_col=cols[0],min_row=r0,max_row=r1),titles_from_data=True); ch.set_categories(cats)
        s=ch.series[0]
        for i in range(r1-r0):
            p=DataPoint(idx=i); p.graphicalProperties.solidFill=PAL[i%len(PAL)]; s.dPt.append(p)
        s.dLbls=DataLabelList(); s.dLbls.showPercent=True
        for a_ in ('showVal','showCatName','showSerName','showLegendKey','showLeaderLines'): setattr(s.dLbls,a_,False)
        return ch
    ch=BarChart() if kind in ('bar','combo') else LineChart()
    ch.title=title
    base=cols[:1] if kind=='combo' else cols
    for c in base: ch.add_data(Reference(ws,min_col=c,min_row=r0,max_row=r1),titles_from_data=True)
    ch.set_categories(cats)
    colors=colors or PAL
    for i,s in enumerate(ch.series):
        if kind=='line': color_line(s,colors[i%len(colors)])
        else: s.graphicalProperties.solidFill='8AB8F7' if kind=='combo' else colors[i%len(colors)]
    if kind in('bar','combo'):
        ch.gapWidth=50
        if stacked: ch.grouping='stacked'; ch.overlap=100
        if horizontal: ch.type='bar'; ch.x_axis.scaling.orientation='maxMin'
    if kind=='combo':
        ln=LineChart()
        for c in cols[1:]: ln.add_data(Reference(ws,min_col=c,min_row=r0,max_row=r1),titles_from_data=True)
        for s in ln.series: color_line(s,'D62728',28000,True)
        ch+=ln
    if y_title: ch.y_axis.title=y_title; ch.y_axis.title.overlay=False
    return ch
CH={}
def block(ws,key,kind,title,df,fmt,cols=None,h=7.5,w=22,anchor='I',**kw):
    r0=ws.row
    heading_c=ws.cell(r0,1,_rl(ws,title)); heading_c.font=Font(name=F,size=12,bold=True,color=NAVY); r0+=1
    if not len(df) or not len(df.columns)>1:
        ws.cell(r0,1,'No data for this selection').font=Font(name=F,size=9,italic=True); ws.row=r0+3
        return r0,r0
    r1=put(ws,r0,1,df,fmt)
    cols=cols or list(range(2,len(df.columns)+1))
    def build(hh=h,ww=w):
        ch=make(ws,kind,title,r0,r1,cols,**kw); finish(ch,hh,ww,'r' if kind=='pie' else 'b'); return ch
    ws.add_chart(build(),f'{anchor}{r0}')
    CH[key]=build
    ws.row=max(r1+3,r0+int(h*2)+3)
    return r0,r1
def chart_sheet(name,title,sub,first=24,n=7):
    ws=sheet(name,title,sub); ws.column_dimensions['A'].width=first
    for i in range(2,2+n-1): ws.column_dimensions[L(i)].width=13
    return ws
def topn(s,n=8,label='Other'):
    s=s.sort_values(ascending=False)
    if len(s)>n: s=pd.concat([s.head(n),pd.Series({label:s.iloc[n:].sum()})])
    return s
def two(a_,b_,names=('2026','2025'),order=None,n=None,key='Item'):
    f=pd.concat([a_,b_],axis=1).fillna(0); f.columns=list(names)
    if order: f=f.reindex([o for o in order if o in f.index])
    elif n: f=f.sort_values(names[0],ascending=False).head(n)
    return f.rename_axis(key).reset_index()
net=d[d.net]; n26=net[net.Y26]; n25=net[net.Y25]
M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
def bym(q,col,val='val',how='sum'):
    s=q.groupby(q[col].dt.month)[val].agg(how); s.index=[M[i-1] for i in s.index]; return s
def crate(q,keys):
    g=q.groupby(keys)['Booking ID'].nunique(); c=q[q.canc].groupby(keys)['Booking ID'].nunique()
    return (c.reindex(g.index).fillna(0)/g),g
# ================= PAST PICK-UP
pp=chart_sheet('Past pick-up','Past pick-up: how bookings came in, week by week',"Net room nights (all rooms, cancellations excluded) by the ISO week the booking was created. 4-wk avg = that week and the three before it (fewer in weeks 1 to 3). Recent weeks can still lose cancellations.")
def weekly(y,val,how='sum'):
    x=net[(net.iy==y)&(net.iw<=52)&(net.day<=ASOF)]
    return x.groupby('iw')[val].agg(how).reindex(range(1,53)).fillna(0)
def rolling(key,title,y,val,label,how='sum',fmt='int'):
    s=weekly(y,val,how)
    df=pd.DataFrame({'Week':[f'{y} W{i:02d}' for i in s.index],label:s.values,'4-wk avg':None})
    r0,r1=block(pp,key,'combo',title,df,[fmt,'int'],h=8.5,w=30,anchor='E')
    col='B'
    for i,r in enumerate(range(r0+1,r1+1)):
        c=pp.cell(r,3,f'=AVERAGE({col}{max(r0+1,r-3)}:{col}{r})'); c.number_format=FMT['int' if fmt=='int' else fmt]
    return r0,r1
rolling('rn26','Weekly room nights & 4-week rolling average, 2026',YR,'rn','Weekly RN')
rolling('rn25','Weekly room nights & 4-week rolling average, 2025',PY,'rn','Weekly RN')
rolling('v26','Weekly booking value & 4-week rolling average, 2026 (€)',YR,'val','Weekly value','sum','eur')
rolling('b26','Weekly bookings & 4-week rolling average, 2026',YR,'Booking ID','Weekly bookings','nunique')
a4=weekly(YR,'rn').rolling(4,min_periods=1).mean(); b4=weekly(PY,'rn').rolling(4,min_periods=1).mean()
block(pp,'roll','line','4-week average room nights, 2026 vs 2025',pd.DataFrame({'Week':[f'W{i:02d}' for i in range(1,53)],'2026':a4.values,'2025':b4.values}),'int',h=8.5,w=30,anchor='E')
x=net[(net.iy==YR)&(net.iw<=52)&(net.day<=ASOF)]
cc=x.pivot_table(index='iw',columns='Country',values='rn',aggfunc='sum').reindex(range(1,53)).fillna(0)
cc=cc[cc.sum().sort_values(ascending=False).index[:3]]; cc.insert(0,'Week',[f'W{i:02d}' for i in cc.index])
block(pp,'wkc','line','Weekly room nights by destination country, 2026 (top 3)',cc,'int',h=8.5,w=30,anchor='G')
# past stay months: lead windows
PAST0=(DMIN+pd.DateOffset(months=3)).replace(day=1)
past=net[(net.ci<=ASOF)&(net.ci>=PAST0)]
win=pd.cut(past['Lead Time'],[-1,7,30,90,10**6],labels=['0-7 days before','8-30 days','31-90 days','91+ days'])
for y,yt in ((YR,'2026'),(PY,'2025')):
    q=past[past.ci.dt.year==y]
    if not len(q): continue
    t=q.assign(w_=win[q.index].astype(str)).pivot_table(index=q.ci.dt.month,columns='w_',values='rn',aggfunc='sum').fillna(0)
    t=t.reindex(columns=['91+ days','31-90 days','8-30 days','0-7 days before'],fill_value=0); t.insert(0,'Stay month',[f'{M[i-1]} {y}' for i in t.index]); t.columns=[str(c) for c in t.columns]
    block(pp,f'lw{yt}','bar',f'Past stay months {yt}: when the room nights were picked up',t,'int',w=24,anchor='G',stacked=True)
    if y==PY and PAST0.year==PY: pp.cell(pp.row-2,1,f'{PY} starts at {PAST0:%B}: earlier stay months miss bookings made before the data begins.').font=Font(name=F,size=9,italic=True)
# booking curves
days=[180,150,120,90,60,45,30,21,14,7,3,0]
def curve(period):
    q=net[net.ci.dt.to_period('M')==pd.Period(period)]
    return [int(q[q['Lead Time']>=k].rn.sum()) for k in days]
stay_months=[CURVE_END-i for i in range(8,-1,-1)]
for grp in range(3):
    ms_=stay_months[grp*3:grp*3+3]
    t={'Days before check-in':[str(k) for k in days]}
    for m_ in ms_:
        for back in (0,12):
            mm=m_-back
            t[f'{M[mm.month-1]} {mm.year}']=curve(str(mm))
    t=pd.DataFrame(t); t.columns=[str(c) for c in t.columns]
    title=f'Booking curve, stays {ms_[0].strftime("%b %Y")} to {ms_[-1].strftime("%b %Y")}: room nights on the books by days before check-in'
    r0=pp.row
    block(pp,f'curve_{grp}','line','Booking curve '+str(grp+1),t,'int',h=9,w=24,anchor='I',colors=['1F3A5F','9DB4D0','E08A2E','F5CFA3','2E7D32','B7D7B9'])
    pp.cell(r0,1,title)
# ================= SALES CHARTS
sc=chart_sheet('Sales charts','Sales mix and trends in charts','Net booking value unless stated. '+PERIOD_TXT)
ci=pd.Index(M)
block(sc,'mv','bar','Net booking value by booking month (€)',two(bym(n26,'created'),bym(n25,'created'),order=M,key='Month'),'eur')
block(sc,'mrn','line','Net room nights by booking month',two(bym(n26,'created','rn'),bym(n25,'created','rn'),order=M,key='Month'),'int')
adr=lambda q: bym(q,'created')/bym(q,'created','rn')
block(sc,'adr','line','Average value per room night by booking month (€)',two(adr(n26),adr(n25),order=M,key='Month'),'eur')
block(sc,'leadm','line','Average lead time by booking month (days)',two(bym(n26,'created','Lead Time','mean'),bym(n25,'created','Lead Time','mean'),order=M,key='Month'),'dec')
def pie(ws,key,title,col,n=8,q=n26):
    s=topn(q.groupby(col).val.sum(),n)
    s=s[s>0]
    block(ws,key,'pie',title,s.rename_axis(col).reset_index(name='Value'),'eur',w=20,anchor='E')
pie(sc,'pc26','Value by destination country 2026','Country')
pie(sc,'pc25','Value by destination country 2025','Country',q=n25)
pie(sc,'psm','Value by source market 2026','Source Market')
pie(sc,'psm25','Value by source market 2025','Source Market',q=n25)
pie(sc,'pcl','Value by client 2026','Client Name')
pie(sc,'pdt','Value by distribution type 2026','Distribution Type',6)
pie(sc,'pmeal','Value by meal basis 2026','Meal Basis',2)
pie(sc,'pref','Value by refundability 2026','Refundability')
pie(sc,'poff','Value with and without offer 2026','Offer used')
for key,title,col,order in [('lead','Net bookings value by lead time (€)','Lead bucket',LB),('los','Net booking value by length of stay (€)','LOS bucket',LO)]:
    block(sc,key,'bar',title,two(n26.groupby(col).val.sum(),n25.groupby(col).val.sum(),order=order,key=col),'eur')
for key,title,col,n in [('city','Top 10 cities: net value (€)','Master City',10),('prop','Top 15 properties: net value (€)','Property',15),('smk','Top 12 source markets: net value (€)','Source Market',12),('cli','Top 12 clients: net value (€)','Client Name',12)]:
    block(sc,key,'bar',title,two(n26.groupby(col).val.sum(),n25.groupby(col).val.sum(),n=n,key=col),'eur',h=9,horizontal=True)
# ================= FUTURE PICK-UP CHARTS
fc=chart_sheet('Pick-up charts','Future pick-up in charts','Stay month = check-in month. Gross = all bookings created, so both years are compared at the same point. LY = one year earlier.')
pm=p[['Stay month']]
for key,title,a_,b_,fmt in [('frn','2027 gross room nights on the books vs same point last year','grn_n','grn_l','int'),('fv','2027 gross value on the books vs same point last year (€)','gv_n','gv_l','eur'),('fb','2027 gross bookings on the books vs same point last year','gb_n','gb_l','int')]:
    block(fc,key,'line' if key!='fv' else 'bar',title,pd.DataFrame({'Stay month':p['Stay month'],'2027 now':p[a_],'2026 at same point':p[b_]}),fmt)
block(fc,'fin','bar','2027 net value on the books vs where 2026 finished (€)',pd.DataFrame({'Stay month':p['Stay month'],'2027 net now':p['v_n'],'2026 final net':p['finv']}),'eur')
sx=d.assign(sm=d.ci.dt.to_period('M'))
bm=pd.period_range(FUT0-1,periods=13,freq='M')
block(fc,'fwk','bar','Last week pick-up by stay month (gross room nights)',pd.DataFrame({'Stay month':[m.strftime('%b %Y') for m in bm],
    'Last week':[sx[sx.LW&(sx.sm==m)].rn.sum() for m in bm],'Prior week':[sx[sx.PW&(sx.sm==m)].rn.sum() for m in bm],'Same week LY':[sx[sx.LYW&(sx.sm==m-12)].rn.sum() for m in bm]}),'int')
fq=sx[(sx.sm>=FUT0)&(sx.sm<=FUT0+2)&(sx.day<=ASOF)]
FQ=FUT0.strftime('%b')+' to '+(FUT0+2).strftime('%b %Y')
s=topn(fq[fq.net].groupby('Country').val.sum(),5)
block(fc,'fq1','pie',f'Stays {FQ}: net value on the books by country',s[s>0].rename_axis('Country').reset_index(name='Value'),'eur',w=20,anchor='E')
s=topn(fq[fq.net].groupby('Source Market').val.sum(),8)
block(fc,'fq1s','pie',f'Stays {FQ}: net value on the books by source market',s.rename_axis('Source market').reset_index(name='Value'),'eur',w=20,anchor='E')
# ================= CANCELLATION HEATMAP
hm=sheet('Cancellation heatmap','Cancellation heatmaps','Cell = cancelled bookings / all bookings created (green low, red high). Blank = fewer than 20 bookings, too few to read. '+PERIOD_TXT)
hm.column_dimensions['A'].width=46
for i in range(2,20): hm.column_dimensions[L(i)].width=11
def heat(title,q,row,col,rows=None,cols=None,note=None):
    rate,cnt=crate(q,[row,col])
    if not len(cnt): return
    R=rate.where(cnt>=20).unstack(); N=cnt.unstack()
    R=R.reindex(index=rows if rows is not None else R.index,columns=cols if cols is not None else R.columns)
    allr,_=crate(q,[row]); allc,_=crate(q,[col])
    heading(hm,title,note)
    r0=hm.row
    hdr=[str(row)]+[str(c) for c in R.columns]+['All']
    for j,h in enumerate(hdr,1):
        c=hm.cell(r0,j,h); c.font=Font(name=F,size=9,bold=True,color='FFFFFF'); c.fill=HF; c.alignment=Alignment(horizontal='center',wrap_text=True)
    for i,idx in enumerate(R.index,1):
        hm.cell(r0+i,1,str(idx)).font=Font(name=F,size=9)
        for j,cn in enumerate(list(R.columns)+['All'],2):
            v=allr.get(idx) if cn=='All' else R.loc[idx,cn]
            c=hm.cell(r0+i,j,None if v is None or pd.isna(v) else float(v)); c.number_format='0%'; c.font=Font(name=F,size=9,bold=cn=='All'); c.alignment=Alignment(horizontal='center')
            c.border=Border(left=Side(style='thin',color='FFFFFF'),bottom=Side(style='thin',color='FFFFFF'))
    if len(R):
        hm.conditional_formatting.add(f'B{r0+1}:{L(len(hdr))}{r0+len(R)}',ColorScaleRule(start_type='num',start_value=0,start_color='63BE7B',mid_type='num',mid_value=0.35,mid_color='FFEB84',end_type='num',end_value=0.7,end_color='F8696B'))
    hm.row=r0+len(R)+3
y26=d[d.Y26].copy(); y25=d[d.Y25].copy()
for q in (y26,y25):
    q['Booking month']=np.array([M[i-1] for i in q.created.dt.month],dtype=object)
    q['Check-in month']=q.ci.dt.strftime('%Y-%m')
    q['Booking weekday']=q.created.dt.day_name()
def topv(q,col,n): return list(q[q.canc].groupby(col).val.sum().sort_values(ascending=False).head(n).index)
def topc(q,col,n): return list(q.groupby(col)['Booking ID'].nunique().sort_values(ascending=False).head(n).index)
for y,q in ((2026,y26),(2025,y25)):
    heat(f'Booking month × check-in month, {y}',q,'Booking month','Check-in month',rows=M,cols=sorted(c for c in q['Check-in month'].unique() if c<=str(q.created.max().to_period('M')+9)) if len(q) else [])
for y,q in ((2026,y26),(2025,y25)):
    heat(f'Lead time × length of stay, {y}',q,'Lead bucket','LOS bucket',LB,LO)
heat('Source market × lead time, 2026',y26,'Source Market','Lead bucket',topc(y26,'Source Market',20),LB)
heat('Client × lead time, 2026',y26,'Client Name','Lead bucket',topc(y26,'Client Name',20),LB)
for y,q in ((2026,y26),(2025,y25)):
    heat(f'Destination city × booking month, {y}',q,'Master City','Booking month',topc(y26,'Master City',20),M)
heat('Client × booking month, 2026',y26,'Client Name','Booking month',topc(y26,'Client Name',20),M)
heat('Property × booking month, 2026 (30 with the most cancelled value)',y26,'Property','Booking month',topv(y26,'Property',30),M)
heat('Booking weekday × lead time, 2026',y26,'Booking weekday','Lead bucket',['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],LB)
heat('Distribution type × lead time, 2026',y26,'Distribution Type','Lead bucket',topc(y26,'Distribution Type',10),LB)
hm.freeze_panes='B4'
# ================= CANCELLATION CHARTS
cg=chart_sheet('Cancellation charts','Cancellations in charts','Rate = cancelled / all bookings created. Recent periods have had less time to cancel.')
def rs_(q,col): return crate(q,[col])[0]
def mr_(q): s=crate(q.assign(m=q.created.dt.month),['m'])[0]; s.index=[M[i-1] for i in s.index]; return s
block(cg,'cm','line','Cancellation rate by booking month',two(mr_(y26),mr_(y25),order=M,key='Month'),'pct')
w26,_=crate(d[(d.iy==YR)&(d.iw<=52)&(d.day<=ASOF)],['iw']); w25,_=crate(d[(d.iy==PY)&(d.iw<=52)&(d.day<=ASOF)],['iw'])
block(cg,'cw','line','Cancellation rate by booking week',pd.DataFrame({'Week':[f'W{i:02d}' for i in range(1,53)],'2026':w26.reindex(range(1,53)).values,'2025':w25.reindex(range(1,53)).values}),'pct',w=30,anchor='E')
for key,title,col,order in [('cl_','Cancellation rate by lead time','Lead bucket',LB),('co_','Cancellation rate by length of stay','LOS bucket',LO),('cr_','Cancellation rate by refundability','Refundability',None),('cc_','Cancellation rate by destination country','Country',None)]:
    a_,b_=rs_(y26,col),rs_(y25,col)
    f=two(a_,b_,order=order or list(a_.sort_values(ascending=False).index),key=col)
    block(cg,key,'bar',title,f,'pct')
for key,title,col,n in [('cpc','Cancelled value by country 2026','Country',5),('cps','Cancelled value by source market 2026','Source Market',8),('cpcl','Cancelled value by client 2026','Client Name',8),('cpd','Cancelled value by distribution type 2026','Distribution Type',6)]:
    s=topn(y26[y26.canc].groupby(col).val.sum(),n)
    block(cg,key,'pie',title,s.rename_axis(col).reset_index(name='Cancelled value'),'eur',w=20,anchor='E')
# ================= REBOOKING CHARTS
rg=chart_sheet('Rebooking charts','Rebookings in charts','Cases are dated by the latest booking. '+PERIOD_TXT)
r6=rb[rb.inA]; r5=rb[rb.inB]
block(rg,'rbl','line','Total rebooking loss by month (€)',two(bym(r6,'LastDate','Total'),bym(r5,'LastDate','Total'),order=M,key='Month'),'eur')
block(rg,'rbn','bar','Rebooking cases by month',two(bym(r6,'LastDate','Total','size'),bym(r5,'LastDate','Total','size'),order=M,key='Month'),'int')
block(rg,'rbs','bar','2026 loss by month: price drop and final cancellation (€)',two(bym(r6,'LastDate','Drop'),bym(r6,'LastDate','CancLoss'),('Price drop','Final booking cancelled'),order=M,key='Month'),'eur',stacked=True)
for key,title,col,n in [('rpc','2026 loss by country','Country',5),('rpcl','2026 loss by client of latest booking','LastClient',8),('rpct','2026 loss by city','City',8),('rpo','2026 cases by final outcome','Final status',3),('rps','2026 cases by client switch','Switch',3),('rpg','2026 cases by time between first and latest booking','Gap bucket',8)]:
    s=r6.groupby(col).Total.agg('size' if key in('rpo','rps','rpg') else 'sum')
    s=s[s>0]
    s=s if key=='rpg' else topn(s,n)
    block(rg,key,'pie',title,s.rename_axis(col).reset_index(name='Cases' if key in('rpo','rps','rpg') else 'Loss'),'int' if key in('rpo','rps','rpg') else 'eur',w=20,anchor='E')
block(rg,'rbp','bar','Top 15 hotels by 2026 rebooking loss (€)',r6.groupby('Property').Total.sum().sort_values(ascending=False).head(15).rename_axis('Property').reset_index(name='Loss'),'eur',h=9,horizontal=True)
# ================= MULTI-ROOM CHARTS
mg=chart_sheet('Multi-room charts','Multi-room bookings in charts','Net bookings. '+PERIOD_TXT)
mn=mr[mr.net]
for y in (26,25):
    q=mn[mn[f'Y{y}'].astype(bool)]
    s=q.groupby('Composition').size()
    block(mg,f'mc{y}','pie',f'Bookings by composition 20{y}',s.rename_axis('Composition').reset_index(name='Bookings'),'int',w=20,anchor='E')
    s=q.groupby('Composition').val.sum()
    block(mg,f'mcv{y}','pie',f'Value by composition 20{y}',s.rename_axis('Composition').reset_index(name='Value'),'eur',w=20,anchor='E')
def share(q):
    q=q.assign(m=q.created.dt.month,multi=q.rooms>1); s=q.groupby('m').multi.mean(); s.index=[M[i-1] for i in s.index]; return s
block(mg,'msh','line','Share of net bookings with 2 or more rooms',two(share(mn[mn.Y26]),share(mn[mn.Y25]),order=M,key='Month'),'pct')
block(mg,'mct','bar','Multi-room value by country (€)',two(mn[mn.Y26&(mn.rooms>1)].groupby('Country').val.sum(),mn[mn.Y25&(mn.rooms>1)].groupby('Country').val.sum(),n=5,key='Country'),'eur')
# ================= ALLOTMENT & OFFER CHARTS
ag_=chart_sheet('Allotment & offer charts','Allotment and offers in charts','Allotment: future stay dates in the availability reports. Offers: the live offer file.',first=52)
if len(a):
    dd=dt.copy(); dd['Date']=dd.Date.dt.strftime('%d-%b')
    block(ag_,'ad','line','Booked room nights by stay date, next 90 days',dd[['Date','otb','p28']].rename(columns={'otb':'All booked','p28':'Booked in last 28 days'}),'int',w=30,anchor='E',h=8.5)
    block(ag_,'az','line','Hotels with zero availability or closed, by stay date',dd[['Date','zero','closed']].rename(columns={'zero':'Zero availability','closed':'Fully closed'}),'int',w=30,anchor='E',h=8.5)
    s=acts[30].status.value_counts().sort_index()
    block(ag_,'ast','pie','Hotel status, next 30 days',s.rename_axis('Status').reset_index(name='Hotels'),'int',w=24,anchor='D')
if len(ofr):
    s=m.verdict.value_counts().sort_index()
    block(ag_,'ov','pie','Live offers by performance',s.rename_axis('Verdict').reset_index(name='Offers'),'int',w=24,anchor='D')
    o_=['≤7 days','≤30 days','31-90 days','90+ days','Open-ended']
    block(ag_,'oe','bar','Offers by booking-window expiry',m.bexp.value_counts().reindex(o_).fillna(0).rename_axis('Expiry').reset_index(name='Offers'),'int',anchor='D')
block(ag_,'og','bar','Net value by offer group (€)',two(n26[n26['Offer group']!='No offer'].groupby('Offer group').val.sum(),n25[n25['Offer group']!='No offer'].groupby('Offer group').val.sum(),n=10,key='Offer group'),'eur',anchor='E')
if len(rp):
    s=r2.assign(used=np.where(r2.sb>0,'Sold in 90 days','Not sold')).used.value_counts()
    block(ag_,'rpl','pie','Rate plans sold in the last 90 days',s.rename_axis('Status').reset_index(name='Rate plans'),'int',anchor='D')
# ================= DASHBOARD
db=sheet('Dashboard','Dashboard','Key charts. The numbers behind each are on the chart tabs.')
keys_=[k for k in ['rn26','roll','mv','mrn','pc26','psm','fv','frn','cm','cl_','cpc','rbl','mc26','ov','ast','lead'] if k in CH]
for i,key in enumerate(keys_):
    db.add_chart(CH[key](7.5,16.5),f'{"A" if i%2==0 else "K"}{4+(i//2)*16}')
