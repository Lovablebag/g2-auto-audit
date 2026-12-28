# Summary tab: headline figures, findings written from the selected data by fixed rules, and notes.
s = summary
s.sheet_view.showGridLines = False
s['A1'] = f'Sales performance review, data to {fd(ASOF)}'
s['A1'].font = Font(name=F, size=16, bold=True, color=NAVY)
s['A2'] = f"Filters: {FILTER_TXT}. Values are booking value ('Cost', EUR). {PERIOD_TXT} The two periods are compared, never added together. {WEEK_TXT}"
s['A2'].font = Font(name=F, size=9, italic=True, color='555555')


def kp(q):
    n = q[q.net]
    return {'v': n.val.sum(), 'rn': int(n.rn.sum()), 'b': n['Booking ID'].nunique(), 'g': q['Booking ID'].nunique(),
            'c': q[q.canc]['Booking ID'].nunique(), 'gv': q.val.sum(), 'cv': q[q.canc].val.sum(), 'lead': n['Lead Time'].mean(),
            'los': n.Nights.mean(), 'off': n[n['Offer used'] == 'With offer'].val.sum(), 'multi': n[n.rooms > 1].val.sum()}


FL = ['Y26', 'Y25', 'LW', 'PW', 'LYW', 'L4', 'P4']
K = {f: kp(d[d[f].astype(bool)]) for f in FL}
cols = ['Measure', LAB_A, LAB_B, 'Change', 'Last week', 'Prior week', 'WoW', 'Same week LY', 'vs LY week', 'Last 4 weeks', 'Prior 4 weeks', '4-wk change']
hr = 4
for i, h in enumerate(cols, 1):
    c = s.cell(hr, i, h)
    c.font = Font(name=F, size=10, bold=True, color='FFFFFF')
    c.fill = HF
    c.alignment = Alignment(horizontal='center', wrap_text=True)
rows = [('Net booking value', 'v', 'eur'), ('Net room nights', 'rn', 'int'), ('Net bookings', 'b', 'int'), ('ADR (value / room night)', 'adr', 'eur'),
        ('Avg lead time, days', 'lead', 'dec'), ('Avg length of stay, nights', 'los', 'dec'), ('All bookings created', 'g', 'int'),
        ('Cancelled bookings', 'c', 'int'), ('Cancellation rate', 'rate', 'pct'), ('Gross booking value', 'gv', 'eur'),
        ('Cancelled value', 'cv', 'eur'), ('Value booked with an offer', 'off', 'eur'), ('Value from multi-room bookings', 'multi', 'eur')]
rowof = {k: hr + 1 + j for j, (_, k, _) in enumerate(rows)}
for label, key, kind in rows:
    r = rowof[key]
    s.cell(r, 1, label)
    for col, f in zip([2, 3, 5, 6, 8, 10, 11], FL):
        l = L(col)
        if key == 'adr':
            v = f'=IF({l}{rowof["rn"]}=0,"",{l}{rowof["v"]}/{l}{rowof["rn"]})'
        elif key == 'rate':
            v = f'=IF({l}{rowof["g"]}=0,"",{l}{rowof["c"]}/{l}{rowof["g"]})'
        else:
            v = None if pd.isna(K[f][key]) else float(K[f][key])
        s.cell(r, col, v).number_format = FMT[kind]
    for col, x_, y_ in [(4, 'B', 'C'), (7, 'E', 'F'), (9, 'E', 'H'), (12, 'J', 'K')]:
        if key == 'rate':
            s.cell(r, col, f'=IF(OR({x_}{r}="",{y_}{r}=""),"n/a",{x_}{r}-{y_}{r})').number_format = FMT['pp']
        else:
            s.cell(r, col, f'=IF(N({y_}{r})=0,"n/a",{x_}{r}/{y_}{r}-1)').number_format = FMT['chg']
    for c_ in range(1, 13):
        x = s.cell(r, c_)
        x.font = Font(name=F, size=10, bold=c_ == 1)
        x.border = Border(bottom=thin)
r = hr + len(rows) + 1
s.cell(r, 1, 'Cancellation-rate change is in percentage points. Recent periods have had less time to cancel, so their rates and net figures will move.').font = Font(name=F, size=9, italic=True, color='555555')
r += 2


def money(v):
    v = float(v)
    sign = '-' if v < 0 else ''
    v = abs(v)
    return sign + (f'€{v / 1e6:.2f}M' if v >= 1e6 else f'€{v / 1e3:.0f}k' if v >= 1e4 else f'€{v:,.0f}')


def pct(a_, b_):
    return f'{a_ / b_ - 1:+.0%}' if b_ else 'new'


def movers(dim, up=True, n=4):
    g = pd.concat([d[d.net & d.Y26.astype(bool)].groupby(dim).val.sum().rename('a'),
                   d[d.net & d.Y25.astype(bool)].groupby(dim).val.sum().rename('b')], axis=1).fillna(0)
    g['x'] = g.a - g.b
    g = g[g.x > 0] if up else g[g.x < 0]
    g = g.sort_values('x', ascending=not up).head(n)
    return ', '.join(f'{k} {"+" if x > 0 else ""}{money(x)} ({pct(a_, b_)})' for k, a_, b_, x in g.itertuples())


A, B = K['Y26'], K['Y25']
perf = []
if B['v']:
    perf.append(f"Net value {money(A['v'])} against {money(B['v'])} ({pct(A['v'], B['v'])}); room nights {pct(A['rn'], B['rn'])}, bookings {pct(A['b'], B['b'])}.")
    if A['rn'] and B['rn']:
        perf.append(f"Value per room night {money(A['v'] / A['rn'])} against {money(B['v'] / B['rn'])}.")
else:
    perf.append(f"Net value {money(A['v'])} in {LAB_A}. There is nothing in {LAB_B} to compare with.")
if K['PW']['v']:
    perf.append(f"Last week {money(K['LW']['v'])} against {money(K['PW']['v'])} the week before ({pct(K['LW']['v'], K['PW']['v'])}).")
if K['P4']['v']:
    perf.append(f"Last 4 weeks {pct(K['L4']['v'], K['P4']['v'])} in value on the prior 4.")
better, worse = [], []
for dim, name in [('Country', 'Countries'), ('Master City', 'Cities'), ('Source Market', 'Source markets'), ('Client Name', 'Clients'), ('Property', 'Properties')]:
    if d[dim].nunique() < 2:
        continue
    if movers(dim, True):
        better.append(f'{name} up: {movers(dim, True)}.')
    if movers(dim, False):
        worse.append(f'{name} down: {movers(dim, False)}.')
pick = []
pm_ = p[(p.gv_n > 0) | (p.gv_l > 0)].head(4)
if len(pm_):
    pick.append('Gross value on the books against the same point last year: ' + ', '.join(f'{m} {pct(n, l)}' for m, n, l in zip(pm_['Stay month'], pm_.gv_n, pm_.gv_l)) + '.')
canc = []
if A['g']:
    canc.append(f"Cancellation rate {A['c'] / A['g']:.1%}" + (f" against {B['c'] / B['g']:.1%}" if B['g'] else '') + f"; cancelled value {money(A['cv'])}.")
    for dim, name in [('Client Name', 'clients'), ('Master City', 'cities'), ('Lead bucket', 'lead times (days)')]:
        q = d[d.Y26.astype(bool)]
        g = q.groupby(dim).agg(n=('Booking ID', 'nunique'))
        g['c'] = q[q.canc].groupby(dim)['Booking ID'].nunique()
        g = g.fillna(0)
        g = g[g.n >= max(30, g.n.sum() * 0.02)]
        if len(g) > 1:
            top_ = (g.c / g.n).sort_values(ascending=False).head(3)
            canc.append(f'Highest rates among larger {name}: ' + ', '.join(f'{k} {v:.0%}' for k, v in top_.items()) + '.')
reb = []
ra, rb_ = rb[rb.inA], rb[rb.inB]
reb.append(f"{len(ra):,} case{'s' if len(ra) != 1 else ''} in {LAB_A} against {len(rb_):,} in {LAB_B}; loss {money(ra.Total.sum())} against {money(rb_.Total.sum())} "
           f"({money(ra.Drop.sum())} price drop + {money(ra.CancLoss.sum())} final booking cancelled).")
if len(ra):
    g = ra.groupby('LastClient').Total.agg(['size', 'sum']).sort_values('sum', ascending=False).head(3)
    reb.append('Largest by client: ' + ', '.join(f"{k} ({n:,} case{'s' if n != 1 else ''}, {money(v)})" for k, n, v in g.itertuples()) + '.')
other = []
if A['v']:
    other.append(f"Multi-room bookings are {A['multi'] / A['v']:.0%} of net value; bookings with an offer are {A['off'] / A['v']:.0%}.")
if len(a) and acts[30].status.str[:2].isin(['1.', '2.', '3.', '5.']).any():
    st_ = acts[30].status.str[:2].value_counts()
    other.append(f"Next 30 days: {st_.get('2.', 0) + st_.get('3.', 0)} hotels are selling with gaps in availability, {st_.get('1.', 0)} are fully closed and "
                 f"{st_.get('5.', 0)} have open rooms but nothing booked.")
if len(ofr):
    soon = m[(m.days >= 0) & (m.days <= 30)]
    other.append(f"{len(m):,} live offers: {(m.qb >= 3).sum():,} had 3 or more bookings in 90 days; {(m.verdict.str[0] == 'E').sum():,} had none although the hotel is selling.")
    other.append(f"{len(soon):,} offers end within 30 days, {(soon.qb > 0).sum():,} of them with recent bookings.")
FIND = [('Performance', perf), ('Doing better', better), ('Doing worse', worse), ('Pick-up', pick), ('Cancellations', canc),
        ('Rebooking at a lower price', reb), ('Multi-room, allotment, offers', other)]
if OPPS:
    FIND.append((f"Demand opportunities against {CMP['val']}",
                 [f"{o['d'].split(' (')[0]} {o['k']}: {o['ts']:.0%} of the target, {o['ss']:.0%} of the selection." for o in OPPS[:5]]))
for head, items in FIND:
    if not items:
        continue
    c = s.cell(r, 1, head)
    c.font = Font(name=F, size=12, bold=True, color=NAVY)
    for k in range(1, 13):
        s.cell(r, k).fill = SF
    r += 1
    for t in items:
        x = s.cell(r, 1, '•  ' + t)
        x.font = Font(name=F, size=10)
        x.alignment = Alignment(wrap_text=True, vertical='top')
        s.merge_cells(start_row=r, start_column=1, end_row=r, end_column=12)
        s.row_dimensions[r].height = 15 * (len(t) // 150 + 1)
        r += 1
    r += 1
s.column_dimensions['A'].width = 30
for i in range(2, 13):
    s.column_dimensions[L(i)].width = 13.5
s.sheet_properties.tabColor = NAVY

nt = sheet('Notes', 'Definitions, rules and data limits', 'Read before quoting figures.')
status_txt = ('Status filter is Confirmed: net figures count confirmed bookings only; cancellation and rebooking figures use every status.'
              if F_.get('status') == 'Confirmed' else 'Net excludes Cancelled. Booked Out / Book Out count as sales.')
notes = [('Filters', FILTER_TXT), ('Periods', PERIOD_TXT + ' ' + WEEK_TXT),
         ('Calendar tabs', 'Weekly trend, Monthly, Past pick-up and Pick-up always use calendar weeks and months, whatever the date ranges.'),
         ('Booking value', "The 'Cost' column in EUR. The files have no sell price or margin amount, so this is not revenue margin."),
         ('Rows and bookings', 'One row = one room. A booking is one Booking ID. Identical rows are kept as separate rooms.'),
         ('Net / gross', status_txt + " 'Error' rows are dropped."),
         ('Excluded values', f'{int(d.flag_out.sum())} rows priced 50,000 or more look like placeholders: counted, value set to 0. {int((d.Cost < 0).sum())} rows with negative cost are kept.'),
         ('Cancellations', 'The files show current status only, with no cancellation date. Cancellation by week or period means by the date the booking was created.'),
         ('Pick-up', 'Like-for-like pace uses gross bookings. Bookings made before the first creation date in the files are not there.'),
         ('Rebooking', 'Same property, check-in, check-out, passengers, lead guest name (titles and case ignored) and room count; latest booking cheaper than the first; all earlier ones cancelled. Zero or negative values are not used. Common names could produce a few false matches.'),
         ('Allotment', "'Available' is read as rooms still open and 'Sold' as room nights already sold. The client filter does not apply."),
         ('Offers', 'Matched on property name + offer code (not all codes appear in bookings). Production of zero means no booking in the selection carried that code for that hotel.'),
         ('Weeks', 'The Weekly trend uses ISO weeks. The Summary uses calendar dates.')]
for k, v in notes:
    nt.cell(nt.row, 1, k).font = Font(name=F, size=10, bold=True)
    c = nt.cell(nt.row, 2, v)
    c.font = Font(name=F, size=10)
    c.alignment = Alignment(wrap_text=True, vertical='top')
    nt.cell(nt.row, 1).alignment = Alignment(vertical='top')
    nt.row_dimensions[nt.row].height = 15 * (len(v) // 105 + 1)
    nt.row += 1
nt.column_dimensions['A'].width = 22
nt.column_dimensions['B'].width = 110
