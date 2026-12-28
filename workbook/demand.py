# Demand: the selection against the "Compare vs" target, same filters on both sides, selection left out of the target.
DEM = bool(CMP.get('type') and CMP.get('val') and not RANGE_ON)
OPPS = []
if DEM:
    col_ = {'master': 'Master City', 'city': 'City', 'prop': 'Property'}[CMP['type']]
    other = {k: F_.get(k) for k in ['clients', 'chains', 'owners']}
    m_ = (full[col_] == CMP['val']) & engine.row_filter(full, other, SALES_MAP, geography=False) & engine._contract_ok(full, 'Contract', F_.get('contract'), 'Source')
    base = full.net if F_.get('status') == 'Confirmed' else pd.Series(True, index=full.index)
    sub_ = full[scope & base & full.Y26].copy()
    tgt = full[m_ & ~scope & base & full.Y26].copy()
    TNAME = f"{CMP['val']} (without the selection)"
    if not len(sub_) or not len(tgt):
        sheet('Demand', 'Demand: selection against ' + TNAME, 'Nothing to compare: the selection or the target has no bookings in the period.')
        DEM = False

if DEM:
    for q in (sub_, tgt):
        q['LOS'] = pd.cut(q.Nights, [-1, 1, 2, 3, 7, 14, 10**6], labels=['1', '2', '3', '4-7', '8-14', '15+']).astype(str)
        q['BW'] = pd.cut(q['Lead Time'], [-10**6, 7, 14, 30, 60, 90, 10**6], labels=['0-7', '8-14', '15-30', '31-60', '61-90', '90+']).astype(str)
        q['Arrival day'] = q.ci.dt.day_name()
        q['Check-in month'] = q.ci.dt.strftime('%Y-%m')
        q['Booking month'] = q.created.dt.strftime('%Y-%m')
    WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    DIMS = [('Length of stay (nights)', 'LOS', ['1', '2', '3', '4-7', '8-14', '15+'], None),
            ('Booking window (days before check-in)', 'BW', ['0-7', '8-14', '15-30', '31-60', '61-90', '90+'], None),
            ('Source market (top 10 of the target, by room nights)', 'Source Market', None, 'rn'),
            ('Refundability', 'Refundability', None, None),
            ('Meal basis', 'Meal Basis', None, None),
            ('Occupancy', 'Passengers', None, None),
            ('Arrival day', 'Arrival day', WD, None),
            ('Check-in month', 'Check-in month', None, None),
            ('Booking month', 'Booking month', None, None)]
    ws = sheet('Demand', 'Demand: selection against ' + TNAME,
               f'Filters: {FILTER_TXT}. {PERIOD_TXT.split(";")[0]}. Shares, not volumes, so different sizes can be compared. '
               'Gap = selection share minus target share. "Few" = fewer than 30 bookings on both sides of the segment.')
    charts_ = []
    tot = []
    for n_, f_ in [('Room lines', lambda q: len(q)), ('Bookings', lambda q: q['Booking ID'].nunique()), ('Room nights', lambda q: int(q.rn.sum())),
                   ('Value (EUR)', lambda q: float(q.val.sum())), ('Value per room night', lambda q: float(q.val.sum() / q.rn.sum()) if q.rn.sum() else 0),
                   ('Average lead time (days)', lambda q: float(q['Lead Time'].mean())), ('Average stay (nights)', lambda q: float(q.Nights.mean()))]:
        tot.append({'m': n_, 's': f_(sub_), 't': f_(tgt)})
    heading(ws, 'Totals')
    table(ws, pd.DataFrame(tot), [('Measure', 'text', 'm'), ('Selection', 'int', 's'), ('Target', 'int', 't')], widths=False)
    for title, c_, order, by in DIMS:
        def cnt(q):
            g = q.groupby(c_)
            return g.rn.sum() if by else g.size()
        s_, t_ = cnt(sub_), cnt(tgt)
        if order:
            keys = [k for k in order if k in s_.index or k in t_.index]
        elif c_ in ('Check-in month', 'Booking month'):
            keys = sorted(set(s_.index) | set(t_.index))[:24]
        else:
            keys = list(t_.sort_values(ascending=False).head(10).index)
        sn, tn = sub_.groupby(c_).size(), tgt.groupby(c_).size()
        rows = [{'k': k, 's': int(s_.get(k, 0)), 't': int(t_.get(k, 0)), 'ss': s_.get(k, 0) / s_.sum(), 'ts': t_.get(k, 0) / t_.sum(),
                 'few': 'Few' if sn.get(k, 0) < 30 and tn.get(k, 0) < 30 else ''} for k in keys]
        unit = 'room nights' if by else 'bookings'
        heading(ws, title)
        hr_, last_r = table(ws, pd.DataFrame(rows), [('Segment', 'text', 'k'), (f'Selection {unit}', 'int', 's'), ('Selection share', 'pct', 'ss'),
                                                     (f'Target {unit}', 'int', 't'), ('Target share', 'pct', 'ts'),
                                                     ('Gap (pts)', 'pp', '={Selection share}-{Target share}'), ('Data', 'text', 'few')], widths=False)
        charts_.append((title, c_, hr_, last_r))
        if c_ not in ('Check-in month', 'Booking month'):
            OPPS += [{'d': title, 'k': r['k'], 'ss': r['ss'], 'ts': r['ts'], 'gap': r['ts'] - r['ss'], 'n': int(tn.get(r['k'], 0))}
                     for r in rows if r['ts'] - r['ss'] >= 0.05 and tn.get(r['k'], 0) >= 30]
    OPPS.sort(key=lambda r: -r['gap'])
    if OPPS:
        heading(ws, 'Opportunities: segments where the target is strong and the selection is weak', 'Gap of 5 points or more, with at least 30 target bookings.')
        table(ws, pd.DataFrame(OPPS), [('Dimension', 'text', 'd'), ('Segment', 'text', 'k'), ('Selection share', 'pct', 'ss'), ('Target share', 'pct', 'ts'),
                                       ('Target ahead by (pts)', 'pct', 'gap'), ('Target bookings', 'int', 'n')], widths=False)
    ws.column_dimensions['A'].width = 40
    for i in range(2, 8):
        ws.column_dimensions[L(i)].width = 18
    dc = sheet('Demand charts', 'Demand in charts: selection against ' + TNAME, 'Shares of the period, taken from the Demand tab.')
    for i, (title, c_, hr_, last_r) in enumerate(charts_):
        line = c_ in ('Check-in month', 'Booking month')
        ch = LineChart() if line else BarChart()
        ch.title = title
        for col in (3, 5):
            ch.add_data(Reference(ws, min_col=col, min_row=hr_, max_row=last_r), titles_from_data=True)
        ch.set_categories(Reference(ws, min_col=1, min_row=hr_ + 1, max_row=last_r))
        for s, colour in zip(ch.series, ['1F3A5F', 'E08A2E']):
            if line:
                color_line(s, colour)
            else:
                s.graphicalProperties.solidFill = colour
        finish(ch, 7.5, 17)
        dc.add_chart(ch, f'{"A" if i % 2 == 0 else "K"}{4 + (i // 2) * 16}')
