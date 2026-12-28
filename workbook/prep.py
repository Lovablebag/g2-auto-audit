# Periods, filters and derived columns. Runs in the namespace set up by engine.generate().
F_ = dict(OPTS.get('filters') or {})
RNG = OPTS.get('rng') or {}
CMP = OPTS.get('cmp') or {}
full = RAW
full['val'] = full.Cost.where(full.Cost < 50000, 0.0)   # implausible prices are treated as placeholders
full['flag_out'] = full.Cost >= 50000
full['canc'] = full.Status.eq('Cancelled')
full['net'] = full.Status.eq('Confirmed') if F_.get('status') == 'Confirmed' else ~full.canc
full['rn'] = full.Nights
full['day'] = full.created.dt.normalize()

ASOF = full.day.max()
TODAY = ASOF + DAY
YR, PY = ASOF.year, ASOF.year - 1
YEAR1 = pd.DateOffset(years=1)
LYASOF = ASOF - YEAR1                      # same point last year, for pick-up
DMIN = full.day.min()
D90 = ASOF - 89 * DAY
FUT0 = (ASOF + 10 * DAY).to_period('M')    # first future stay month shown
CURVE_END = (ASOF + 7 * DAY).to_period('M') - 1   # last completed stay month

RANGE_ON = bool(RNG.get('on') and RNG.get('a', {}).get('from') and RNG.get('a', {}).get('to')
                and RNG.get('b', {}).get('from') and RNG.get('b', {}).get('to'))
BASIS = 'ci' if RANGE_ON and RNG.get('basis') == 'stay' else 'created'
if RANGE_ON:
    A0, A1 = T(RNG['a']['from']), T(RNG['a']['to'])
    B0, B1 = T(RNG['b']['from']), T(RNG['b']['to'])
    OFFSET_AB = A0 - B0
    LAB_A, LAB_B = 'Range A', 'Range B'
else:
    A0, A1 = T(YR, 1, 1), ASOF
    B0, B1 = T(PY, 1, 1), LYASOF
    OFFSET_AB = ASOF - LYASOF
    LAB_A, LAB_B = str(YR), str(PY)


def fd(x, y=True):
    return f'{x.day} {x:%b %Y}' if y else f'{x.day} {x:%b}'


def span(x, z):
    return f'{fd(x, x.year != z.year)} to {fd(z)}'


PERIOD_TXT = (f'{LAB_A} = {span(A0, A1)}; {LAB_B} = {span(B0, B1)}, by {"stay date (check-in)" if BASIS == "ci" else "booking date"}.'
              if RANGE_ON else f'{YR} = {span(A0, A1)}; {PY} = {span(B0, B1)}, by booking date.')
W1, W0 = ASOF, ASOF - 6 * DAY             # last week
P1, P0 = W0 - DAY, W0 - 7 * DAY           # prior week
LW0, LW1 = W0 - 364 * DAY, W1 - 364 * DAY  # same week last year
Q1_, Q0_ = ASOF, ASOF - 27 * DAY          # last 4 weeks
R1_, R0_ = Q0_ - DAY, Q0_ - 28 * DAY      # prior 4 weeks
WEEK_TXT = f'Last week = {span(W0, W1)}; prior = {span(P0, P1)}; last 4 weeks = {span(Q0_, Q1_)} against {span(R0_, R1_)}.'


def relabel(s, calendar):
    """Templates are written with 2026 / 2025 / 2027; show the real years, or Range A / Range B."""
    if not isinstance(s, str):
        return s
    a_, b_ = (str(YR), str(PY)) if calendar else (LAB_A, LAB_B)
    sa, sb = (a_[-2:], b_[-2:]) if a_.isdigit() else ('A', 'B')
    s = s.replace('2027', '\x01').replace('2026', '\x02').replace('2025', '\x03')
    s = re.sub(r'\b26\b(?=\W*$)', '\x04', s)
    s = re.sub(r'\b25\b(?=\W*$)', '\x05', s)
    for k, v in [('\x01', str(YR + 1)), ('\x02', a_), ('\x03', b_), ('\x04', sa), ('\x05', sb)]:
        s = s.replace(k, v)
    return s


def flag(df, col, x, z):
    return df[col].dt.normalize().between(x, z)


for f_, c_, x_, z_ in [('Y26', BASIS, A0, A1), ('Y25', BASIS, B0, B1), ('LW', 'created', W0, W1), ('PW', 'created', P0, P1),
                       ('LYW', 'created', LW0, LW1), ('L4', 'created', Q0_, Q1_), ('P4', 'created', R0_, R1_),
                       ('LY4', 'created', Q0_ - 364 * DAY, Q1_ - 364 * DAY)]:
    full[f_] = flag(full, c_, x_, z_)

LB = ['0 (same day)', '1-3', '4-7', '8-14', '15-30', '31-60', '61-90', '91-180', '181+']
LO = ['1', '2', '3', '4', '5-7', '8-14', '15+']

# ---------- selection
SALES_MAP = {'country': 'Country', 'master': 'Master City', 'city': 'City', 'prop': 'Property', 'clients': 'Client Name',
             'chains': 'Chain', 'owners': 'Contract Owner'}
scope = engine.row_filter(full, F_, SALES_MAP) & engine._contract_ok(full, 'Contract', F_.get('contract'), 'Source')
if not scope.any():
    raise ValueError('No sales rows match these filters.')

for c in ['Country', 'Master City', 'City', 'Property', 'Source Market', 'Client Name', 'Distribution Type', 'Channel',
          'Meal Basis', 'Rating', 'Contract', 'Chain', 'Market Office', 'Contract Owner', 'Passengers', 'Client Country']:
    full[c] = full[c].fillna('(none / independent)' if c == 'Chain' else '(blank)').astype(str)
full['Lead bucket'] = pd.cut(full['Lead Time'], [-10**6, 0, 3, 7, 14, 30, 60, 90, 180, 10**6], labels=LB).astype(str)
full['LOS bucket'] = pd.cut(full.Nights, [-1, 1, 2, 3, 4, 7, 14, 10**6], labels=LO).astype(str)
full['Refundability'] = np.where(full['Non-Refundable'] == 'Yes', 'Non-refundable', 'Refundable')
size = full.groupby('Booking ID').size()
full['rooms'] = full['Booking ID'].map(size)
full['Rooms in booking'] = full.rooms.astype(str) + ' room(s)'

offer = full.Offer.fillna('').astype(str)
full['ocode'] = offer.str.split(':').str[0].str.strip().str.upper()


def otype(s, t):
    if not s:
        return 'No offer'
    if isinstance(t, str) and t:
        return t
    x = s.lower()
    for k, v in [('flash', 'Flash Sale'), ('black friday', 'Flash Sale'), ('sale', 'Flash Sale'), ('early', 'Early Booking'),
                 ('eb', 'Early Booking'), ('last minute', 'Last Minute'), ('lm', 'Last Minute'), ('long stay', 'Long Stay'),
                 ('night', 'Long Stay'), ('ls', 'Long Stay'), ('mobile', 'Mobile / Opaque'), ('opaque', 'Mobile / Opaque'),
                 ('op', 'Mobile / Opaque'), ('non-ref', 'Non-ref offer')]:
        if (len(k) <= 3 and re.match(k + r'\d*\b', x)) or (len(k) > 3 and k in x):
            return v
    return 'Other promo'


pairs = list(zip(offer, full['Offer Type'].fillna('')))
kinds = {p: otype(*p) for p in set(pairs)}
full['Offer group'] = [kinds[p] for p in pairs]
full['Offer used'] = np.where(offer == '', 'No offer', 'With offer')
iso = full.created.dt.isocalendar()
full['iy'] = iso.year.astype(int)
full['iw'] = iso.week.astype(int)
d = full[scope].copy()

# ---------- the other three reports, filtered on what they can be filtered on
a = AVAIL.copy()
amap = {'country': 'Country', 'master': 'Master City', 'city': 'City', 'prop': 'Property', 'chains': 'Chain', 'owners': 'Contract Owner'}
a = a[engine.row_filter(a, F_, amap) & engine._contract_ok(a, 'Contract Type', F_.get('contract'))].copy()


def filter_plans(t):
    pmap = {'country': 'Country', 'city': 'City', 'prop': 'Property', 'chains': 'Chain', 'owners': 'Contract Owner'}
    pmap = {k: v for k, v in pmap.items() if v in t}
    ok = engine.row_filter(t, F_, pmap)
    if F_.get('master'):                       # these two reports have no Master City column
        ok &= t.Property.isin(set(full.loc[full['Master City'] == F_['master'], 'Property'])
                              | set(AVAIL.loc[AVAIL['Master City'] == F_['master'], 'Property']))
    if 'Type' in t:
        ok &= engine._contract_ok(t, 'Type', F_.get('contract'))
    return t[ok].copy()


rp = filter_plans(RP)
ofr = filter_plans(OFFERS)
FILTER_TXT = engine.describe(F_)
