net=d[d.net]
# ---------- Rate plans
rps=sheet('Rate plans','Rate plan report vs sales',"Rate Plan Report (rate plans with rates from today). A rate plan 'sold' if the same property + RP code has a net booking created in the last 90 days.")
rp['RP Code']=rp['RP Code'].astype(str); rp['Margin']=pd.to_numeric(rp['Margin'],errors='coerce')
sold=net[net.day>=D90].assign(code=lambda x:x['Rate Plan'].fillna('').str.split(':').str[0]).groupby(['Property','code']).agg(sb=('Booking ID','nunique'),sv=('val','sum'))
r2=rp.groupby(['Property','RP Code'],as_index=False).agg(Country=('Country','first'),meal=('Meal Plan','first'),canc=('Cancellation Type','first'),opq=('Opaque','first'),otype=('Offer Type','first'),cs=('Contract Status',lambda s:'Live' if 'Live' in set(s) else s.iloc[0]),margin=('Margin','mean'))
r2=r2.join(sold,on=['Property','RP Code']).fillna({'sb':0,'sv':0}); r2['otype']=r2.otype.fillna('').replace('','(no offer type)')
for label,keys in [('Meal plan',['meal']),('Cancellation type',['canc']),('Opaque',['opq']),('Offer type',['otype']),('Contract status',['cs']),('Country',['Country'])]:
    f=r2.groupby(keys).agg(n=('sb','size'),used=('sb',lambda s:(s>0).sum()),sb=('sb','sum'),sv=('sv','sum'),margin=('margin','mean')).reset_index().sort_values('n',ascending=False)
    heading(rps,label); table(rps,f,[(label,'text',keys[0]),('Rate plans','int','n'),('Sold in 90d','int','used'),('% sold','pct',ratio('Sold in 90d','Rate plans')),('Bookings 90d','int','sb'),('Value 90d','eur','sv'),('Avg contracted margin','pct','margin')],widths=False)
live=rp[rp['Contract Status']=='Live'].groupby(['Property','Country','City'],as_index=False).agg(n=('RP Code','nunique'),owner=('Contract Owner','first'))
pq=net[net.day>=D90].groupby('Property')['Booking ID'].nunique()
last_=net.groupby('Property').created.max(); v25=net[net.Y25].groupby('Property').val.sum(); v26=net[net.Y26].groupby('Property').val.sum()
nos=live[~live.Property.isin(pq.index)].copy(); nos['last']=nos.Property.map(last_); nos['v26']=nos.Property.map(v26).fillna(0); nos['v25']=nos.Property.map(v25).fillna(0)
nos=nos.sort_values(['v26','v25'],ascending=False)
heading(rps,f'Live hotels with rates but no net booking in 90 days ({len(nos)} of {len(live)})')
table(rps,nos,[('Property','text','Property'),('City','text','City'),('Country','text','Country'),('Rate plans','int','n'),('Contract owner','text','owner'),('Last net booking created','date','last'),('Value 2026','eur','v26'),('Value 2025','eur','v25')],widths=False)
rps.column_dimensions['A'].width=55
for i in range(2,9): rps.column_dimensions[L(i)].width=18
