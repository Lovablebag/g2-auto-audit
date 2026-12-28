"""Builds the sales performance workbook from the four report types, in Python or in the browser (Pyodide).

generate(files, opts) -> bytes of an .xlsx. `files` is a list of (name, bytes); `opts` mirrors the
filters of region.html: {filters:{...}, cmp:{type,val}, rng:{on,basis,a:{from,to},b:{from,to}}}.
All data stays in memory; nothing is read from or sent to anywhere else.
"""
import io, os, re, warnings
import numpy as np
import pandas as pd
import openpyxl

warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__))
T = pd.Timestamp
DAY = pd.Timedelta(days=1)

SALES_COLS = ['Created (UTC)', 'Booking ID', 'Country', 'Master City', 'City', 'Chain', 'Property', 'Rating', 'Contract',
              'Source', 'Contract Owner', 'Check-In', 'Check-Out', 'Nights', 'Passengers', 'Room Code', 'Rate Plan',
              'Meal Basis', 'Offer', 'Offer Type', 'Cost', 'Lead Name', 'Market Office', 'Client Country',
              'Client Name', 'Distribution Type', 'Channel', 'Source Market', 'Lead Time', 'Status', 'Non-Refundable']


def _dates(df, cols):
    """Same rule as the app: dd/mm/yyyy (or mm/dd when the file shows it) becomes ISO."""
    pat = r'^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(.*)$'
    for c in cols:
        if c not in df:
            continue
        s = df[c].fillna('').astype(str)
        m = s.str.extract(pat)
        hit = m[0].notna()
        if not hit.any():
            continue
        first, second = m.loc[hit, 0].astype(int), m.loc[hit, 1].astype(int)
        mdy = bool((second > 12).any() and not (first > 12).any())
        d_, mo = (m[1], m[0]) if mdy else (m[0], m[1])
        iso = m[2] + '-' + mo.str.zfill(2) + '-' + d_.str.zfill(2) + m[3].fillna('')
        df[c] = s.where(~hit, iso)


def _xlsx_table(data, key='Contract ID'):
    ws = openpyxl.load_workbook(io.BytesIO(data), data_only=True).worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    hi = next((i for i, r in enumerate(rows) if any(str(c).strip() == key for c in r)), 0)
    head = [str(c).strip() if c is not None else '' for c in rows[hi]]
    body = [r for r in rows[hi + 1:] if any(c not in (None, '') for c in r)]
    df = pd.DataFrame(body, columns=head)
    return df.loc[:, [c for c in df.columns if c]]


def load(files):
    sales, avail, rp, of = [], [], None, None
    for name, data in files:
        if re.search(r'daily.creations', name, re.I) and name.lower().endswith('.csv'):
            df = pd.read_csv(io.BytesIO(data), encoding='utf-8-sig', low_memory=False,
                             usecols=lambda c: c in SALES_COLS)
            _dates(df, ['Created (UTC)', 'Check-In', 'Check-Out'])
            sales.append(df)
        elif re.search(r'availability', name, re.I) and name.lower().endswith('.csv'):
            df = pd.read_csv(io.BytesIO(data), encoding='utf-8-sig', low_memory=False)
            _dates(df, ['Date'])
            avail.append(df)
        elif re.search(r'rate.plan', name, re.I) and rp is None:
            rp = _xlsx_table(data)
        elif re.search(r'offer.details', name, re.I) and of is None:
            of = _xlsx_table(data)
    if not sales or not avail or rp is None or of is None:
        raise ValueError('Need Daily Creations, Availability, Rate Plan and Offer Details.')
    d = pd.concat(sales, ignore_index=True)
    missing = [c for c in SALES_COLS if c not in d]
    if missing:
        raise ValueError('Daily Creations is missing columns: ' + ', '.join(missing))
    d['created'] = pd.to_datetime(d['Created (UTC)'], format='ISO8601', errors='coerce', utc=True).dt.tz_localize(None)
    d['ci'] = pd.to_datetime(d['Check-In'], errors='coerce')
    d['co'] = pd.to_datetime(d['Check-Out'], errors='coerce')
    d = d[d.created.notna() & d.ci.notna() & d.co.notna() & (d.Status != 'Error')].reset_index(drop=True)
    for c in ['Cost', 'Nights', 'Lead Time']:
        d[c] = pd.to_numeric(d[c], errors='coerce').fillna(0)
    d['Nights'] = d.Nights.astype(int)
    a = pd.concat(avail, ignore_index=True)
    a['Date'] = pd.to_datetime(a.Date, errors='coerce')
    for c in ['Available', 'Sold']:
        a[c] = pd.to_numeric(a[c], errors='coerce').fillna(0)
    return d, a[a.Date.notna()], rp, of


def _contract_ok(df, col, want, source=None):
    if not want:
        return pd.Series(True, index=df.index)
    v = df[col].fillna('').astype(str)
    if want in ('Static', 'Margin'):
        return v == want
    if want == 'Direct':
        return v.isin(['Margin', 'Static'])
    if want == 'Dynamic':
        ok = v == 'Dynamic'
        if source is not None:
            ok &= df[source].fillna('').str.lower().str.contains('synxis|hyperguest marketplace', regex=True)
        return ok
    return v == want


def row_filter(df, f, cols, geography=True):
    """cols maps a filter key to the column it applies to in this table."""
    ok = pd.Series(True, index=df.index)
    keys = ['country', 'master', 'city', 'prop'] if geography else []
    for k in keys:
        if f.get(k) and k in cols:
            ok &= df[cols[k]].fillna('').astype(str) == f[k]
    for k in ['clients', 'chains', 'owners']:
        if f.get(k) and k in cols:
            ok &= df[cols[k]].isin(f[k])
    return ok


def describe(f, extra=()):
    lab = [('country', 'Country'), ('master', 'Master city'), ('city', 'City'), ('prop', 'Property'), ('status', 'Status'),
           ('contract', 'Contract'), ('clients', 'Client'), ('chains', 'Chain'), ('owners', 'Contract owner')]
    out = []
    for k, n in lab:
        v = f.get(k)
        if v:
            out.append(n + ': ' + (', '.join(v[:6]) + (f' and {len(v) - 6} more' if len(v) > 6 else '') if isinstance(v, list) else v))
    return '; '.join(out + list(extra)) or 'No filters (everything in the files)'


def generate(files, opts=None, progress=None):
    opts = opts or {}
    say = progress or (lambda m: None)
    say('Reading the files')
    d, a, rp, ofr = load(files)
    ns = {'__builtins__': __builtins__, 'pd': pd, 'np': np, 're': re, 'T': T, 'DAY': DAY, 'io': io,
          'engine': __import__(__name__), 'RAW': d, 'AVAIL': a, 'RP': rp, 'OFFERS': ofr, 'OPTS': opts, 'say': say}
    for name, msg in [('lib.py', None), ('prep.py', 'Preparing the data'), ('build.py', 'Building the analysis tabs'),
                      ('charts.py', 'Drawing the charts'), ('demand.py', 'Comparing demand'),
                      ('summary.py', 'Writing the summary'), ('finish.py', 'Saving the workbook')]:
        if msg:
            say(msg)
        with open(os.path.join(HERE, name), encoding='utf-8') as fh:
            exec(compile(fh.read(), name, 'exec'), ns)
    return ns['RESULT']
