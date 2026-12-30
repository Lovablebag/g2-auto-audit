/* Action Plan worker: reads the reports off the main thread and keeps only the columns it needs. Files stay on this computer. */
importScripts('https://cdnjs.cloudflare.com/ajax/libs/PapaParse/5.4.1/papaparse.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', './action-plan-core.js');

const c = v => String(v == null ? '' : v).trim();
// Rate Plan and Offer Details start with a preamble (it even has a "Property" line), so their own key is looked for first.
const STRONG_KEYS = ['Booking ID', 'Available', 'RP Code', 'Offer Code'];
const HEAD_KEYS = ['Property', 'Hotel', 'Hotel Name', 'Property Name', 'Name'];

function sheetRows(buf) {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const grid = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  let hi = grid.findIndex(r => r.some(x => STRONG_KEYS.includes(c(x))));
  if (hi < 0) hi = grid.findIndex(r => r.filter(x => c(x)).length > 1 && r.some(x => HEAD_KEYS.includes(c(x))));
  if (hi < 0) hi = 0;
  const head = (grid[hi] || []).map(c);
  return { head, rows: grid.slice(hi + 1).filter(r => r.some(x => x !== '')).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))) };
}
function csvRows(file, onRows) {
  return new Promise((resolve, reject) => Papa.parse(file, { header: true, skipEmptyLines: true, transformHeader: h => h.replace(/^\uFEFF/, '').trim(), chunk: res => onRows(res.data, res.meta.fields), complete: resolve, error: reject }));
}

self.onmessage = async e => {
  const { files, prospectFiles } = e.data;
  const data = { sales: [], avail: [], rateplans: [], offers: [] }, prospects = [], notes = [];
  const avail = new Map();
  let done = 0;
  const raw = { sales: [], avail: [] };
  try {
    let leftOutRn = 0;
    for (const file of files) {
      self.postMessage({ type: 'progress', text: 'Reading ' + file.name, pct: Math.round(done++ / (files.length + prospectFiles.length) * 100) });
      const isCsv = /\.(csv|tsv|txt)$/i.test(file.name);
      let kind = null;
      const take = (rows, head) => {
        if (!kind) kind = AP.detectKind(file.name, head);
        if (kind === 'sales') {
          AP.fixDates(rows, ['Created (UTC)', 'Check-In']);
          for (const r of rows) {
            const s = AP.saleRow(r); if (!s) continue;
            if (AP.managed(r)) data.sales.push(s);
            else if (!s.canc) leftOutRn += s.nights;
          }
        } else if (kind === 'avail') {
          AP.fixDates(rows, ['Date']);
          for (const r of rows) {
            const prop = c(r['Property']), date = c(r['Date']);
            if (!prop || !/^\d{4}-/.test(date)) continue;
            const open = Number(r['Available']) > 0 && !/^y/i.test(c(r['Full Closure']));
            const key = prop + '\u0001' + date, cur = avail.get(key);
            if (cur) cur.open = cur.open || open;
            else avail.set(key, { prop, date, open, country: c(r['Country']), mc: c(r['Master City']), city: c(r['City']), chain: c(r['Chain']), owner: c(r['Contract Owner']), rating: c(r['Rating']), contract: c(r['Contract Type']) });
          }
        } else if (kind === 'rateplans') {
          AP.fixDates(rows, ['Valid To']);
          for (const r of rows) data.rateplans.push({ prop: c(r['Property']), country: c(r['Country']), city: c(r['City']), chain: c(r['Chain']), owner: c(r['Contract Owner']), live: c(r['Contract Status']).toLowerCase() === 'live', status: c(r['Contract Status']), contract: c(r['Type']), offerType: c(r['Offer Type']), opaque: /^y/i.test(c(r['Opaque'])), active: !c(r['RP Status']) || c(r['RP Status']).toLowerCase() === 'active', validTo: c(r['Valid To']) });
        } else if (kind === 'offers') {
          AP.fixDates(rows, ['Book To', 'Travel To']);
          for (const r of rows) data.offers.push({ prop: c(r['Property']), country: c(r['Country']), city: c(r['City']), owner: c(r['Contract Owner']), code: c(r['Offer Code']), name: c(r['Offer Name']), type: c(r['Offer Type']), bookTo: c(r['Book To']), travelTo: c(r['Travel To']), live: ['Offer Status', 'Contract Status'].every(k => !c(r[k]) || c(r[k]).toLowerCase() === 'live') });
        }
      };
      if (isCsv) await csvRows(file, take);
      else { const s = sheetRows(await file.arrayBuffer()); take(s.rows, s.head); }
      if (!kind) notes.push(file.name + ': not recognised, skipped.');
    }
    data.avail = [...avail.values()];
    AP.classifyOffers(data);
    for (const file of prospectFiles) {
      self.postMessage({ type: 'progress', text: 'Reading ' + file.name, pct: Math.round(done++ / (files.length + prospectFiles.length) * 100) });
      let rows = [], head = [];
      if (/\.(csv|tsv|txt)$/i.test(file.name)) await csvRows(file, (r, h) => { for (const x of r) rows.push(x); head = h; });
      else ({ rows, head } = sheetRows(await file.arrayBuffer()));
      const col = AP.prospectColumns(head);
      if (!col.name) { notes.push(file.name + ': no hotel name column found, skipped.'); continue; }
      const get = (r, k) => col[k] ? c(r[col[k]]) : '';
      for (const r of rows) if (get(r, 'name')) prospects.push({ name: get(r, 'name'), city: get(r, 'city'), country: get(r, 'country'), chain: get(r, 'chain'), stars: get(r, 'stars'), contact: get(r, 'contact') });
    }
    if (leftOutRn) notes.push('Left out ' + leftOutRn.toLocaleString('en-GB') + ' room nights on Dynamic contracts that are not from HyperGuest or SynXis.');
    self.postMessage({ type: 'done', data, prospects, notes });
  } catch (err) {
    self.postMessage({ type: 'error', text: String(err && err.message || err) });
  }
};
