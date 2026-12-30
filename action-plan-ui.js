/* Action Plan page: inputs, on-screen report, price check and Excel export. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const int = n => Math.round(n).toLocaleString('en-US');
  const eur = n => n == null ? '–' : '€' + Math.round(n).toLocaleString('en-US');
  const pct = (n, d = 0) => n == null ? '–' : (n * 100).toFixed(d) + '%';
  const signed = n => n == null ? '–' : (n > 0 ? '+' : '') + (n * 100).toFixed(1) + '%';
  const todayIso = () => new Date().toLocaleDateString('en-CA');

  const ACTIONS = [['cancel', 'Reduce cancellations'], ['lost', 'Re-sign or replace lost hotels'], ['sign', 'Sign new hotels'], ['quiet', 'Wake up quiet hotels'], ['declining', 'Win back declining hotels'],
    ['clients', 'Recover falling clients'], ['offers', 'Offers that perform best'], ['avail', 'Availability'], ['demand', 'Demand comparison']];

  let DATA = null, PROSPECTS = [], PROPS = null, R = null;

  /* ---------- theme (same key as the other tools) ---------- */
  (function () {
    const read = () => { try { return localStorage.getItem('g2.theme'); } catch (e) { return null; } };
    const apply = v => { document.documentElement.dataset.theme = v; const b = $('dark-toggle'); if (b) b.textContent = v === 'dark' ? '☀️ Light' : '🌙 Dark'; };
    apply(read() || 'light');
    const b = $('dark-toggle');
    if (b) b.onclick = () => { const v = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('g2.theme', v); } catch (e) {} apply(v); };
  })();

  /* ---------- loading ---------- */
  $('include').innerHTML = ACTIONS.map(([k, l]) => '<label class="check"><input type="checkbox" data-a="' + k + '" checked> ' + l + '</label>').join('');
  $('files').onchange = () => { $('load').disabled = !$('files').files.length; };
  $('load').onclick = () => {
    $('load').disabled = true; $('loadErr').textContent = ''; $('prog').hidden = false; $('out').innerHTML = ''; $('scopeCard').hidden = true; $('priceCard').hidden = true;
    const w = new Worker('./action-plan-worker.js');
    const fail = t => { $('loadErr').textContent = t; $('prog').hidden = true; $('load').disabled = false; $('fileInfo').textContent = ''; w.terminate(); };
    w.onerror = e => fail('Could not read the files: ' + (e.message || 'worker error'));
    w.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') { $('prog').value = m.pct; $('fileInfo').textContent = m.text; return; }
      if (m.type === 'error') return fail(m.text);
      if (!m.data.sales.length) return fail('No bookings found. A Daily Creations CSV is required. ' + m.notes.join(' '));
      DATA = m.data; PROSPECTS = m.prospects; PROPS = AP.properties(DATA);
      const s = AP.span(DATA);
      $('fileInfo').textContent = int(DATA.sales.length) + ' room lines booked ' + s.min + ' to ' + s.max + ' · ' + int(DATA.avail.length) + ' availability days · ' + int(DATA.rateplans.length) + ' rate plans · ' + int(DATA.offers.length) + ' offers · ' + int(PROSPECTS.length) + ' prospects. Live hotels taken from: ' + AP.liveBasis(DATA) + '.';
      $('loadErr').textContent = m.notes.join(' ');
      $('prog').hidden = true; $('load').disabled = false; w.terminate();
      setupScope();
    };
    w.postMessage({ files: [...$('files').files], prospectFiles: [...$('prospects').files] });
  };

  /* ---------- scope ---------- */
  const uniq = a => [...new Set(a)].filter(Boolean).sort((x, y) => x.localeCompare(y));
  const fill = (el, vals, all) => { el.innerHTML = (all ? '<option value="">All</option>' : '') + vals.map(v => '<option>' + esc(v) + '</option>').join(''); };
  function setupScope() {
    const list = [...PROPS.values()];
    fill($('sCountry'), uniq(list.map(p => p.country)), true);
    const chains = uniq(list.map(p => p.chain)).filter(c => !/^\(?none|independent/i.test(c));
    const parents = uniq(chains.filter(c => c.includes(' - ')).map(c => c.split(' - ')[0])).filter(p => chains.filter(c => c === p || c.startsWith(p + ' - ')).length > 1);
    fill($('sChain'), uniq(chains.concat(parents.map(p => p + ' (all brands)'))), false);
    $('propList').innerHTML = uniq(list.map(p => p.prop)).map(v => '<option value="' + esc(v) + '">').join('');
    cascade(0);
    $('scopeCard').hidden = false; $('dl').hidden = true;
    typeChanged();
  }
  function cascade(from) {
    const list = [...PROPS.values()], c = $('sCountry').value;
    const inC = list.filter(p => !c || p.country === c);
    if (from <= 0) fill($('sMc'), uniq(inC.map(p => p.mc)), true);
    const mc = $('sMc').value;
    fill($('sCity'), uniq(inC.filter(p => !mc || p.mc === mc).map(p => p.city)), true);
  }
  $('sCountry').onchange = () => cascade(0);
  $('sMc').onchange = () => cascade(1);
  function typeChanged() {
    const t = $('sType').value;
    document.querySelectorAll('.sArea').forEach(e => e.hidden = t !== 'area');
    document.querySelector('.sProp').hidden = t !== 'property';
    document.querySelector('.sChain').hidden = t !== 'chain';
    const box = document.querySelector('[data-a="demand"]'); box.disabled = t !== 'property'; box.parentElement.style.opacity = t === 'property' ? 1 : .45;
    const sign = document.querySelector('[data-a="sign"]'); sign.disabled = t === 'property'; sign.parentElement.style.opacity = t === 'property' ? .45 : 1;
    $('out').innerHTML = ''; $('priceCard').hidden = true; $('dl').hidden = true; R = null;
  }
  $('sType').onchange = typeChanged;
  function readScope() {
    const t = $('sType').value;
    if (t === 'property') { const v = $('sProp').value.trim(); return PROPS.has(v) ? { type: t, value: v } : null; }
    if (t === 'chain') return $('sChain').value ? { type: t, value: $('sChain').value } : null;
    return { type: 'area', country: $('sCountry').value, mc: $('sMc').value, city: $('sCity').value };
  }
  const scopeName = s => s.type !== 'area' ? s.value : s.city || s.mc || s.country || 'All destinations';
  const num = (id, d) => { const v = Number($(id).value); return v > 0 ? v : d; };
  const wanted = k => { const b = document.querySelector('[data-a="' + k + '"]'); return b.checked && !b.disabled; };

  /* ---------- analysis ---------- */
  $('run').onclick = () => {
    const scope = readScope();
    $('runErr').textContent = '';
    if (!scope) { $('runErr').textContent = 'Pick a property from the list, or a chain.'; return; }
    $('run').disabled = true; $('run').textContent = 'Working…';
    setTimeout(async () => {
      try { await build(scope); } catch (e) { console.error(e); $('runErr').textContent = 'The plan could not be built: ' + e.message; }
      $('run').disabled = false; $('run').textContent = 'Build action plan';
    }, 30);
  };
  /* ---------- prospect hotels from the directory (same source as Hotel Search) ---------- */
  const directory = new Map();      // country -> hotels, kept until the page is closed
  async function loadCountry(country) {
    const code = countryCode(country);
    if (!code) throw new Error('country name not recognised');
    if (directory.has(code)) return directory.get(code);
    const hotels = [], seen = new Set();
    for (let offset = 0, page = 0; offset != null && page < 100; page++) {
      $('run').textContent = 'Hotel directory: ' + country + ', ' + int(hotels.length) + ' hotels…';
      const res = await fetch('/api/prospects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ countryCode: code, offset }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || ('Request failed ' + res.status));
      let added = 0;
      for (const h of json.hotels) if (!seen.has(h.id)) { seen.add(h.id); hotels.push(h); added++; }
      offset = added ? json.next : null;
    }
    directory.set(code, hotels);
    return hotels;
  }
  async function prospectsFor(scope, opts, inc, note) {
    const source = $('pSource').value, uploaded = source === 'directory' ? [] : PROSPECTS;
    if (source === 'upload' || !(inc.sign || inc.lost) || (scope.type === 'property' && !inc.lost)) return PROSPECTS;
    const lostList = inc.lost ? AP.lost(DATA, scope, opts, []) : null;
    const countries = AP.directoryCountries(DATA, scope, lostList);
    if (scope.type === 'area' && !scope.country && !scope.mc && !scope.city)
      for (const c of $('pExtra').value.split(',').map(s => s.trim()).filter(Boolean)) if (!countries.some(x => x.toLowerCase() === c.toLowerCase())) countries.push(c);
    const out = [];
    for (const country of countries) {
      try {
        const hotels = await loadCountry(country);
        if (!hotels.length) note.push('No directory hotels found for ' + country + '.');
        for (const h of hotels) if (h.name && (!$('pTypes').checked || !h.type || AP.HOTEL_TYPES.has(Number(h.type))))
          out.push({ ...h, city: h.city || '', country, stars: h.stars ? String(h.stars) : '', chain: h.chain && !/not available|independent|no chain/i.test(h.chain) ? h.chain : '', contact: '' });
      } catch (e) { note.push('Directory lookup failed for ' + country + ' (' + e.message + ').'); }
    }
    $('run').textContent = 'Matching ' + int(out.length) + ' prospects…';
    await new Promise(r => setTimeout(r, 30));
    return uploaded.concat(out);
  }

  const codeTables = new Map();      // ISO country -> finder
  async function addCityCodes(rows) {
    const spots = new Map();
    for (const x of rows) if (x.lat && x.lng) { const k = x.country + '|' + x.city; let s = spots.get(k); if (!s) spots.set(k, s = { lat: [], lng: [] }); s.lat.push(x.lat); s.lng.push(x.lng); }
    const mid = a => a.sort((p, q) => p - q)[a.length >> 1], done = new Map();
    for (const country of new Set(rows.map(x => x.country))) {
      const code = countryCode(country);
      if (!code || codeTables.has(code)) continue;
      try { const res = await fetch('/locode/' + code + '.json'); if (res.ok) codeTables.set(code, AP.codeFinder(await res.json())); } catch (e) {}
    }
    for (const x of rows) {
      const k = x.country + '|' + x.city;
      if (!done.has(k)) { const find = codeTables.get(countryCode(x.country)), s = spots.get(k); done.set(k, find ? find(x.city, s ? { lat: mid(s.lat), lng: mid(s.lng) } : null) : ''); }
      x.cityCode = done.get(k);
    }
  }

  async function build(scope) {
    const opts = { today: todayIso(), quietRn: num('quietRn', 50), windowDays: num('windowDays', 90), dropPct: num('dropPct', 20), minPrevRn: num('minPrevRn', 20), horizon: num('horizon', 90), lostRn: num('lostRn', 50) };
    const inc = Object.fromEntries(ACTIONS.map(([k]) => [k, wanted(k)]));
    const note = [];
    const prospects = await prospectsFor(scope, opts, inc, note);
    R = { scope, opts, inc, budget: 0.025, note: note.join(' ') };
    if (inc.cancel) { R.cancelRows = AP.cancelBookings(DATA, scope); R.P = AP.computePlan(R.cancelRows, { stay: true, mkt: true, cell: true, cli: true }); }
    if (inc.lost) R.lost = AP.lost(DATA, scope, opts, prospects);
    if (inc.sign) R.sign = AP.newHotels(DATA, scope, prospects);
    if (inc.sign && R.sign) await addCityCodes(R.sign.list);
    if (inc.sign) R.towns = R.sign ? AP.newTowns(R.sign.list) : [];
    if (inc.quiet) R.quiet = AP.quiet(DATA, scope, opts);
    if (inc.declining) R.declining = AP.declining(DATA, scope, opts);
    if (inc.clients) R.clients = AP.clients(DATA, scope, opts);
    if (inc.offers) R.offers = AP.offerReport(DATA, scope);
    if (inc.avail) R.avail = AP.availability(DATA, scope, opts);
    if (scope.type === 'property') R.level = 'city';
    if (inc.demand) R.demand = AP.demand(DATA, scope.value, R.level);
    render();
    $('dl').hidden = false;
    if (scope.type === 'property') setupPrice(scope.value); else $('priceCard').hidden = true;
  }

  /* ---------- tables: one definition used on screen and in Excel ---------- */
  const T = {
    lost: [['Property', r => r.prop], ['City', r => r.city], ['Stars', r => r.stars], ['Status', r => r.status], ['RN 12m', r => r.rn, 'int'], ['Value 12m', r => r.value, 'eur'], ['Last direct booking', r => r.last], ['Dynamic RN 90d', r => r.dynRn90, 'int'], ['Top clients to win over', r => r.topClients], ['Substitute 1', r => r.sub1], ['Substitute 2', r => r.sub2], ['Substitute 3', r => r.sub3], ['Contract owner', r => r.owner], ['Next step', r => r.todo]],
    declining: [['Property', r => r.name], ['Contract', r => r.contract], ['Status', r => r.status], ['RN before', r => r.prevRn, 'int'], ['RN now', r => r.curRn, 'int'], ['Change', r => r.change, 'pct'], ['Lost RN', r => r.lostRn, 'int'], ['Value before', r => r.prevValue, 'eur'], ['Value now', r => r.curValue, 'eur'], ['Lost value', r => r.lostValue, 'eur'], ['Clients that dropped', r => r.from]],
    quiet: [['Property', r => r.prop], ['City', r => r.city], ['Room nights 12m', r => r.rn, 'int'], ['Value 12m', r => r.value, 'eur'], ['Last booking', r => r.last || 'never'], ['Days open', r => r.openShare, 'pct'], ['Live offers', r => r.offers, 'int'], ['Next step', r => r.todo]],
    drop: first => [[first, r => r.name], ['RN before', r => r.prevRn, 'int'], ['RN now', r => r.curRn, 'int'], ['Change', r => r.change, 'pct'], ['Lost RN', r => r.lostRn, 'int'], ['Value before', r => r.prevValue, 'eur'], ['Value now', r => r.curValue, 'eur'], ['Lost value', r => r.lostValue, 'eur'], [first === 'Property' ? 'Clients that dropped' : 'Hotels that dropped', r => r.from]],
    offerKinds: mine => [['Offer kind', r => r.kind], ['Room nights', r => r.rn, 'int'], ['% of all room nights', r => r.share, 'pct'], ['% within hotels using it', r => r.within, 'pct'], ['Hotels', r => r.hotels, 'int'], ['Typical lead time (days)', r => r.lead, 'int'], ['Typical stay (nights)', r => r.stay, 'int'], ['Value', r => r.value, 'eur']].concat(mine ? [['Your room nights', r => r.mine, 'int']] : []),
    offerTop: [['Offer', r => r.name], ['Kind', r => r.kind], ['Room nights', r => r.rn, 'int'], ['% of all room nights', r => r.share, 'pct'], ['% within hotels using it', r => r.within, 'pct'], ['Hotels', r => r.hotels, 'int'], ['Typical lead time (days)', r => r.lead, 'int'], ['Typical stay (nights)', r => r.stay, 'int'], ['Value', r => r.value, 'eur']],
    towns: [['Town', r => r.city], ['City code', r => r.cityCode], ['Country', r => r.country], ['Hotels to sign', r => r.hotels, 'int'], ['4 and 5 star', r => r.upper, 'int'], ['Most reviewed hotel', r => r.best]],
    sign: [['Hotel', r => r.name], ['City', r => r.city], ['City code', r => r.cityCode], ['Country', r => r.country], ['Chain', r => r.chain], ['Stars', r => r.stars], ['Address', r => r.address], ['Guest rating', r => r.rating], ['Reviews', r => r.reviews], ['Contact', r => r.contact], ['Our hotels in that city', r => r.ourHotels, 'int'], ['Our RN in that city 12m', r => r.cityRn, 'int'], ['Status', r => r.status]],
    perProp: [['Property', r => r.prop], ['City', r => r.city], ['Days open', r => r.openDays, 'int'], ['Days checked', r => r.days, 'int'], ['% of days open', r => r.share, 'pct']],
    daily: [['Date', r => r.date], ['Properties open', r => r.open, 'int'], ['Properties', r => r.total, 'int'], ['% open', r => r.share, 'pct']],
    missing: [['Dimension', r => r.dim], ['Segment', r => r.k], ['Share of comparison hotels', r => r.restShare, 'pct'], ['Your share', r => r.mineShare, 'pct'], ['Their room nights', r => r.rest, 'int'], ['Hotels selling it', r => r.hotels, 'int'], ['Their avg rate per night', r => r.restAdr, 'eur']],
    dim: [['Segment', r => r.k], ['Your RN', r => r.mine, 'int'], ['Your share', r => r.mineShare, 'pct'], ['Comparison RN', r => r.rest, 'int'], ['Comparison share', r => r.restShare, 'pct'], ['Your rate / night', r => r.mineAdr, 'eur'], ['Their rate / night', r => r.restAdr, 'eur']],
    rates: [['Stay month', r => r.month], ['Your RN', r => r.mineRn, 'int'], ['Your avg rate / night', r => r.mine, 'eur'], ['Comparison RN', r => r.restRn, 'int'], ['Their avg rate / night', r => r.rest, 'eur'], ['Their median rate / night', r => r.restMedian, 'eur']],
    closures: [['Type', r => r.kind], ['Source market or client', r => r.who], ['Property', r => r.prop], ['Flexible room nights', r => r.n, 'int'], ['Cancelled', r => r.c, 'int'], ['Cancellation rate', r => r.c / r.n, 'pct'], ['Kept revenue lost', r => r.k, 'eur']]
  };
  function table(cols, rows, empty) {
    if (!rows.length) return '<p class="hint">' + (empty || 'Nothing to report with the current thresholds.') + '</p>';
    const shown = rows.slice(0, 200);
    const cell = (r, [, f, t]) => { const v = f(r); if (v == null || (t && v === '')) return '<td class="n">–</td>'; return t ? '<td class="n">' + (t === 'eur' ? eur(v) : t === 'pct' ? pct(v) : int(v)) + '</td>' : '<td>' + esc(v) + '</td>'; };
    return '<div class="scroll"><table><thead><tr>' + cols.map(c => '<th class="' + (c[2] ? 'n' : '') + '">' + c[0] + '</th>').join('') + '</tr></thead><tbody>' +
      shown.map(r => '<tr>' + cols.map(c => cell(r, c)).join('') + '</tr>').join('') + '</tbody></table></div>' + (rows.length > 200 ? '<p class="hint">First 200 of ' + int(rows.length) + '. The Excel file has all of them.</p>' : '');
  }
  const card = (id, title, note, body) => '<section class="card" id="sec-' + id + '"><h3>' + title + '</h3>' + (note ? '<p class="hint">' + note + '</p>' : '') + body + '</section>';
  const sumOf = (a, k) => a.reduce((s, x) => s + x[k], 0);
  const periodNote = w => 'Booking dates ' + w.cur[0] + ' to ' + w.cur[1] + ' against ' + w.prev[0] + ' to ' + w.prev[1] + ' (' + w.label + '). Cancelled bookings excluded.';

  function summary() {
    const out = [];
    const add = (id, title, big, small) => out.push({ id, title, big, small });
    const i = R.inc;
    if (i.cancel) { const s = planNow(); s ? add('cancel', 'Reduce cancellations', pct(s.today, 1) + ' → ' + pct(s.rate, 1), 'of room nights, ' + eur(s.lost) + ' revenue given up') : add('cancel', 'Reduce cancellations', '–', 'no flexible bookings'); }
    if (i.lost) add('lost', 'Re-sign or replace lost hotels', R.lost ? int(sumOf(R.lost, 'rn')) + ' RN' : '–', R.lost ? int(R.lost.length) + ' hotels, ' + eur(sumOf(R.lost, 'value')) + ' in 12 months' : 'needs the Rate Plan report');
    if (i.sign) add('sign', 'Sign new hotels', R.sign ? int(R.sign.list.filter(x => !x.check).length) : '–', R.sign ? R.sign.list.filter(x => x.check).length + ' more to check' : 'no prospects to show');
    if (i.quiet) add('quiet', 'Wake up quiet hotels', int(R.quiet.length), 'under ' + R.opts.quietRn + ' room nights in 12 months');
    if (i.declining) add('declining', 'Win back declining hotels', int(sumOf(R.declining.list, 'lostRn')) + ' RN', int(R.declining.list.length) + ' hotels, net drop of ' + eur(sumOf(R.declining.list, 'lostValue')));
    if (i.clients) add('clients', 'Recover falling clients', int(sumOf(R.clients.list, 'lostRn')) + ' RN', int(R.clients.list.length) + ' clients, net drop of ' + eur(sumOf(R.clients.list, 'lostValue')));
    if (i.offers) { const k = R.offers.kinds[0]; add('offers', 'Offers that perform best', k ? int(k.rn) + ' RN' : '–', k ? esc(k.kind) + ', ' + pct(k.share, 1) + ' of all room nights' : 'no offers sold'); }
    if (i.avail) add('avail', 'Availability', R.avail && R.avail.days ? pct(R.avail.avg) : '–', R.avail ? 'average days open, next ' + R.avail.days : 'no availability report');
    if (i.demand) add('demand', 'Demand comparison', R.demand && R.demand.selling ? int(R.demand.missing.length) : '–', R.demand && R.demand.selling ? 'gaps against ' + R.demand.area : 'nothing to compare');
    return out;
  }
  const planNow = () => R.P ? AP.planRules(R.P, AP.pickAt(R.P, R.budget)) : null;
  const closureRows = s => [...s.markets.map(x => ({ kind: 'Source market', who: x.mkt, prop: 'All', ...pick(x) })), ...s.cells.map(x => ({ kind: 'Market × hotel', who: x.mkt, prop: x.prop, ...pick(x) })), ...s.clients.map(x => ({ kind: 'Client × hotel', who: x.mkt, prop: x.prop, ...pick(x) }))];
  const pick = x => ({ n: x.n, c: x.c, k: x.k });

  function cancelBody() {
    const s = planNow();
    if (!s) return '<p class="hint">No flexible bookings to work on.</p>';
    const bal = AP.BUDGETS.map(b => ({ b, s: AP.planRules(R.P, AP.pickAt(R.P, b / 100)) })).filter(x => x.s);
    return '<div class="kpi"><div><span class="hint">Cancellation rate today</span><b>' + pct(s.today, 1) + '</b></div><div><span class="hint">Achievable rate</span><b>' + pct(s.rate, 1) + '</b></div><div><span class="hint">Revenue given up</span><b>' + eur(s.lost) + '</b><span class="hint">' + pct(s.lostShare, 2) + ' of non-cancelled</span></div><div><span class="hint">Maximum stay (flexible)</span><b>' + (s.maxStay ? s.maxStay + ' nights' : 'no limit') + '</b></div></div>' +
      '<h4>Balance</h4>' + table([['Max loss', r => r.b + '%'], ['Cancellation rate', r => r.s.rate, 'pct'], ['Revenue given up', r => r.s.lost, 'eur'], ['Max stay', r => r.s.maxStay || 'none'], ['Closures', r => r.s.markets.length + r.s.cells.length + r.s.clients.length, 'int']], bal) +
      '<h4>Flexible rate to close</h4>' + table(T.closures, closureRows(s)) + '<p class="hint">Rules are chosen on past bookings, so the gain on future ones will usually be smaller. Closing a rate by customer market may be restricted by law or contract.</p>';
  }
  function availBody() {
    const a = R.avail;
    if (!a || !a.days || !a.perProp.length) return '<p class="hint">No availability rows for this selection from today on.</p>';
    const W = 1000, H = 180, x = i => 40 + i * (W - 50) / Math.max(1, a.daily.length - 1), y = v => 10 + (1 - v) * (H - 30);
    const chart = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%" role="img" aria-label="Share of properties open by date">' +
      [0, .5, 1].map(v => '<line x1="40" x2="' + (W - 10) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="0" y="' + (y(v) + 4) + '">' + v * 100 + '%</text>').join('') +
      '<polyline fill="none" stroke="var(--blue)" stroke-width="2" points="' + a.daily.map((d, i) => x(i) + ',' + y(d.share)).join(' ') + '"/>' +
      '<text x="40" y="' + (H - 2) + '">' + a.start + '</text><text x="' + (W - 10) + '" y="' + (H - 2) + '" text-anchor="end">' + a.end + '</text></svg>';
    return '<h4>Properties open each day</h4>' + chart + '<h4>Days open per property, lowest first</h4>' + table(T.perProp, a.perProp) +
      (a.missing.length ? '<h4>Live hotels not in the availability report (' + a.missing.length + ')</h4>' + table([['Property', r => r.prop], ['City', r => r.city]], a.missing) : '');
  }
  function demandBody() {
    const d = R.demand;
    const sel = '<div style="max-width:320px"><label for="level">Compare with</label><select id="level">' + [['city', 'Other hotels in its City'], ['city*', 'Same City and same star rating'], ['mc', 'Other hotels in its Master City'], ['mc*', 'Same Master City and same star rating']].map(([v, l]) => '<option value="' + v + '"' + (R.level === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>';
    if (!d || !d.selling) return sel + '<p class="hint">No other hotel in that area has bookings in the last 12 months.</p>';
    const t = d.totals;
    const k = (l, a, b) => '<div><span class="hint">' + l + '</span><b>' + a + '</b><span class="hint">comparison: ' + b + '</span></div>';
    return sel + '<p class="hint">' + d.selling + ' other ' + (d.stars ? esc(d.stars) + ' ' : '') + 'hotels in ' + esc(d.area) + ' with sales, this property excluded. Booked ' + d.from + ' to ' + d.to + '. These are our own bookings on those hotels, not the whole market.</p>' +
      '<div class="kpi">' + k('Room nights', int(t.mineRn), int(t.avgHotelRn) + ' per hotel') + k('Avg rate per night', eur(t.mineAdr), eur(t.restAdr)) + k('Cancellation rate', pct(t.mineCanc, 1), pct(t.restCanc, 1)) + '</div>' +
      '<h4>What the others sell and you barely do</h4>' + table(T.missing, d.missing, 'No segment with 5% or more of their sales is missing here.') +
      '<h4>Rates actually booked, by stay month</h4>' + table(T.rates, d.rates) +
      d.dims.map(x => '<details><summary><b>' + x.title + '</b></summary>' + table(T.dim, x.rows) + '</details>').join('');
  }

  function render() {
    const i = R.inc, parts = [];
    parts.push('<section class="card"><h3>Action plan · ' + esc(scopeName(R.scope)) + '</h3><div class="kpi" id="summary"></div>' + (R.note ? '<p class="hint">' + esc(R.note) + '</p>' : '') + '<p class="hint">Sales counted: Margin and Static contracts, plus Dynamic from HyperGuest or SynXis. Ranked by room nights (RN).</p>' + '</section>');
    if (i.cancel) parts.push(card('cancel', 'Reduce cancellations', 'Arrivals so far, internal G2 clients left out. Only the flexible rate can be closed.',
      '<div class="row" style="margin-bottom:12px"><div style="width:290px"><label for="budget">Max revenue loss acceptable (%)</label><input id="budget" type="number" min="0" max="10" step="0.1" value="' + R.budget * 100 + '"></div><input id="budgetR" type="range" min="0" max="10" step="0.1" value="' + R.budget * 100 + '" style="flex:1;min-width:200px"></div><div id="cancelBody"></div>'));
    if (i.lost) parts.push(card('lost', 'Re-sign or replace lost hotels', 'Hotels with at least ' + R.opts.lostRn + ' room nights on a direct contract in 12 months that have no current rates, a held contract, or rates ending within 90 days. Substitutes are only hotels you have not signed, from the source chosen in step 2: same stars first and never more than one star apart, then same city, nearest and most reviewed. A renamed hotel can show up here too.',
      R.lost ? table(T.lost, R.lost) : '<p class="hint">Upload the Rate Plan report to see this.</p>'));
    if (i.sign) parts.push(card('sign', 'Sign new hotels', R.sign ? R.sign.have + ' prospects are already in your data and are left out. Name matching is approximate: check the flagged ones.' : '',
      R.sign ? table(T.sign, R.sign.list, 'No prospect falls in this selection.') + (R.towns.length ? '<h4>Towns where you have no hotel yet</h4>' + table(T.towns, R.towns) : '') : '<p class="hint">No prospects. Choose the hotel directory in step 2, or upload a list in step 1.</p>'));
    if (i.quiet) parts.push(card('quiet', 'Wake up quiet hotels', 'Live hotels under ' + R.opts.quietRn + ' room nights booked in the 12 months to ' + AP.span(DATA).max + ', closest to the limit first.' + (AP.span(DATA).min > AP.addDays(AP.span(DATA).max, -364) ? ' Your files cover less than 12 months, so this list is longer than it should be.' : ''), table(T.quiet, R.quiet)));
    if (i.declining) parts.push(card('declining', 'Win back declining hotels', periodNote(R.declining.w) + ' All hotels with sales. "No current rates" = a direct contract with no rates from today in the Rate Plan report: check that first. Quiet and lost hotels are not repeated here.', table(T.declining, R.declining.list)));
    if (i.clients) parts.push(card('clients', 'Recover falling clients', periodNote(R.clients.w) + ' Internal G2 clients left out.', table(T.drop('Client'), R.clients.list)));
    if (i.offers) { const o = R.offers; parts.push(card('offers', 'Offers that perform best', 'Booked ' + o.from + ' to ' + o.to + (o.area ? ', all hotels in ' + esc(o.area) + ' including this one' : '') + '. ' + pct(o.total ? o.onOffer / o.total : 0, 1) + ' of ' + int(o.total) + ' room nights were sold with a promotion. Opaque, Mobile and Non-refundable on their own (' + int(o.leftOut) + ' room nights) only replace a rate plan and are not ranked.',
      o.kinds.length ? '<h4>By kind of offer</h4>' + table(T.offerKinds(R.scope.type === 'property'), o.kinds) + '<h4>Top 30 offers by name</h4>' + table(T.offerTop, o.top) : '<p class="hint">No promotion was sold in this selection.</p>')); }
    if (i.avail) parts.push(card('avail', 'Availability', R.avail ? 'A property is open on a date when any room has availability above 0 and no full closure. Room counts are ignored. Stay dates ' + R.avail.start + ' to ' + R.avail.end + (R.avail.days < R.avail.asked ? ' (the report ends before the ' + R.avail.asked + ' days asked).' : '.') : '', availBody()));
    if (i.demand) parts.push(card('demand', 'Demand comparison', '', '<div id="demandBody"></div>'));
    $('out').innerHTML = parts.join('');
    const drawSummary = () => { $('summary').innerHTML = summary().map(s => '<a href="#sec-' + s.id + '"><span class="hint">' + s.title + '</span><b>' + s.big + '</b><span class="hint">' + s.small + '</span></a>').join(''); };
    drawSummary();
    if (i.cancel) {
      $('cancelBody').innerHTML = cancelBody();
      const set = v => { R.budget = Math.max(0, Math.min(10, Number(v) || 0)) / 100; $('cancelBody').innerHTML = cancelBody(); drawSummary(); };
      $('budget').onchange = e => { $('budgetR').value = e.target.value; set(e.target.value); };
      $('budgetR').oninput = e => { $('budget').value = e.target.value; set(e.target.value); };
    }
    if (i.demand) {
      const draw = () => { $('demandBody').innerHTML = demandBody(); $('level').onchange = e => { R.level = e.target.value; R.demand = AP.demand(DATA, R.scope.value, R.level); draw(); drawSummary(); }; };
      draw();
    }
  }

  /* ---------- price check (uses the app's existing /api/liteapi-rates) ---------- */
  let P = { hotel: null, rows: [], prop: '', busy: false, run: 0 };
  const storeKey = () => 'g2.plan.price.' + P.prop;
  const save = () => { try { localStorage.setItem(storeKey(), JSON.stringify({ hotel: P.hotel, rows: P.rows })); } catch (e) {} };
  const newDates = () => AP.priceDates(todayIso()).map(d => ({ ...d, any: null, flex: null, nr: null, ours: '', note: '' }));
  async function api(body) {
    const res = await fetch('/api/liteapi-rates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || ('Request failed ' + res.status));
    return json;
  }
  function countryCode(name) {
    try {
      const dn = new Intl.DisplayNames(['en'], { type: 'region' }), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (const a of A) for (const b of A) { const n = dn.of(a + b); if (n && n !== a + b && n.toLowerCase() === name.toLowerCase()) return a + b; }
    } catch (e) {}
    return name.length === 2 ? name.toUpperCase() : '';
  }
  function setupPrice(prop) {
    const p = PROPS.get(prop);
    let saved = null; try { saved = JSON.parse(localStorage.getItem('g2.plan.price.' + prop) || 'null'); } catch (e) {}
    // saved dates are reused only while all of them are still in the future
    const ok = saved && saved.rows && saved.rows.length === 10 && saved.rows.every(r => r.checkin > todayIso());
    P = { prop, hotel: saved && saved.hotel || null, rows: ok ? saved.rows : newDates(), busy: false, run: P.run + 1 };
    $('pCountry').value = countryCode(p.country); $('pCity').value = p.city; $('pName').value = prop; $('pHits').hidden = true; $('pStatus').textContent = '';
    $('priceCard').hidden = false; drawPrice();
  }
  const marketOf = r => r[$('pBasis').value];
  function drawPrice() {
    const cur = $('pCur').value;
    const money = m => m == null ? '–' : Number(m.total).toFixed(2) + ' <span class="hint">' + esc(m.board) + '</span>';
    $('pHotel').textContent = P.hotel ? P.hotel.name + ' · ' + [P.hotel.address, P.hotel.city].filter(Boolean).join(', ') : 'No hotel selected';
    $('pRun').disabled = !P.hotel || P.busy;
    $('pTable').innerHTML = '<thead><tr><th>Check-in</th><th class="n">Nights</th><th class="n">Cheapest (' + cur + ')</th><th class="n">Flexible</th><th class="n">Non-refundable</th><th style="width:150px">My rate (stay total)</th><th class="n">My rate vs market</th><th></th></tr></thead><tbody>' +
      P.rows.map((r, i) => '<tr><td>' + r.checkin + ' <span class="hint">' + new Date(r.checkin + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) + '</span></td><td class="n">' + r.nights + '</td><td class="n">' + money(r.any) + '</td><td class="n">' + money(r.flex) + '</td><td class="n">' + money(r.nr) + '</td><td><input type="number" min="0" step="0.01" data-ours="' + i + '" value="' + esc(r.ours) + '" aria-label="My rate for ' + r.checkin + '"></td><td class="n" id="diff' + i + '"></td><td class="hint">' + esc(r.note) + '</td></tr>').join('') + '</tbody>';
    document.querySelectorAll('[data-ours]').forEach(el => el.oninput = () => { P.rows[+el.dataset.ours].ours = el.value; diffs(); save(); });
    diffs();
  }
  function diffs() {
    const got = [];
    P.rows.forEach((r, i) => {
      const m = marketOf(r), d = AP.diffPct(Number(r.ours), m && m.total), el = $('diff' + i);
      el.textContent = signed(d); el.className = 'n ' + (d == null ? '' : d > 0 ? 'neg' : 'pos');
      if (d != null) got.push(d);
    });
    $('pSummary').innerHTML = got.length ? '<b>' + got.length + ' dates compared:</b> on average your rate is ' + signed(got.reduce((a, b) => a + b, 0) / got.length) + ' against the market. Higher than market on ' + got.filter(d => d > 0).length + ', lower on ' + got.filter(d => d < 0).length + '.' : '<span class="hint">Type your rates to see the difference. + means you are more expensive.</span>';
  }
  $('pBasis').onchange = () => drawPrice();
  const clearRates = () => { for (const r of P.rows) { r.any = r.flex = r.nr = null; r.note = ''; } P.run++; P.busy = false; $('pStatus').textContent = ''; save(); drawPrice(); };
  ['pAdults', 'pNat', 'pCur', 'pBoard'].forEach(id => $(id).onchange = clearRates);
  $('pDates').onclick = () => { P.rows = newDates(); clearRates(); };
  $('pFind').onclick = async () => {
    const country = $('pCountry').value.trim(), city = $('pCity').value.trim(), name = $('pName').value.trim(), box = $('pHits');
    box.hidden = false; box.textContent = 'Searching…';
    try {
      let j = await api({ mode: 'hotels', countryCode: country, cityName: city, hotelName: name });
      let note = '';
      if (!j.hotels.length && city) { j = await api({ mode: 'hotels', countryCode: country, cityName: city, hotelName: '' }); note = 'No match on the name. Hotels in the city:'; }
      box.innerHTML = (note ? '<span class="hint">' + note + '</span>' : '') + (j.hotels.length ? j.hotels.map((h, i) => '<div class="hit"><div><b>' + esc(h.name) + '</b> <span class="hint">' + esc([h.address, h.city].filter(Boolean).join(', ')) + '</span></div><button class="btn" data-use="' + i + '">Use</button></div>').join('') : '<span class="hint">No hotel found. Shorten the name.</span>');
      box.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { P.hotel = j.hotels[+b.dataset.use]; box.hidden = true; clearRates(); });
    } catch (e) { box.innerHTML = '<span class="err">' + esc(e.message) + '</span>'; }
  };
  const low = rates => { const a = rates.filter(r => r.total != null); return a.length ? a.reduce((m, r) => r.total < m.total ? r : m) : null; };
  const slim = r => r && { total: r.total, board: r.board, room: r.room };
  $('pRun').onclick = async () => {
    const run = ++P.run; P.busy = true; $('pRun').disabled = true;
    const rows = P.rows;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      $('pStatus').textContent = 'Loading date ' + (i + 1) + ' of ' + rows.length + '…';
      const body = { mode: 'rates', hotelId: P.hotel.id, checkin: r.checkin, checkout: AP.addDays(r.checkin, r.nights), currency: $('pCur').value, guestNationality: $('pNat').value.trim().toUpperCase(), adults: Number($('pAdults').value) || 2, boardType: $('pBoard').value || undefined, maxRates: 200 };
      try {
        const all = (await api(body)).rates || [];
        // the service returns the 40 cheapest, so flexible rates are asked for separately
        const flex = (await api({ ...body, refundableOnly: true })).rates || [];
        if (run !== P.run) return;
        const board = x => !body.boardType || x.board === body.boardType;
        const a = all.filter(board), f = flex.filter(x => board(x) && x.refundable);
        r.any = slim(low(a.concat(f))); r.flex = slim(low(f)); r.nr = slim(low(a.filter(x => !x.refundable)));
        r.note = r.any ? '' : 'No availability';
      } catch (e) { if (run !== P.run) return; r.any = r.flex = r.nr = null; r.note = e.message; }
      drawPrice(); $('pRun').disabled = true;
    }
    P.busy = false; $('pStatus').textContent = 'Done.'; save(); drawPrice();
  };

  /* ---------- Excel ---------- */
  function addSheet(wb, name, blocks) {
    const ws = wb.addWorksheet(name);
    let row = 1; const widths = [];
    for (const [title, cols, rows] of blocks) {
      ws.getCell(row, 1).value = title; ws.getCell(row, 1).font = { bold: true, size: 13 }; row++;
      cols.forEach((c, j) => { const x = ws.getCell(row, j + 1); x.value = c[0]; x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } }; widths[j] = Math.max(widths[j] || 10, Math.min(42, c[0].length + 3)); });
      row++;
      for (const r of rows) {
        cols.forEach((c, j) => { const x = ws.getCell(row, j + 1), v = c[1](r); x.value = v == null ? '' : v; if (c[2]) x.numFmt = c[2] === 'eur' ? '€#,##0' : c[2] === 'pct' ? '0.0%' : '#,##0'; else widths[j] = Math.max(widths[j], Math.min(42, String(x.value).length + 2)); });
        row++;
      }
      row += 2;
    }
    widths.forEach((w, j) => ws.getColumn(j + 1).width = w);
    return ws;
  }
  function priceSheet(wb) {
    const ws = wb.addWorksheet('Price check');
    ws.getCell('A1').value = 'Price check: ' + P.prop + (P.hotel ? ' (market hotel: ' + P.hotel.name + ')' : ''); ws.getCell('A1').font = { bold: true, size: 13 };
    ws.getCell('A2').value = 'Stay totals in ' + $('pCur').value + '. Fill column F; G calculates against column ' + ({ any: 'C', flex: 'D', nr: 'E' })[$('pBasis').value] + '. + means your rate is higher.';
    ['Check-in', 'Nights', 'Cheapest', 'Flexible', 'Non-refundable', 'My rate', 'Difference %', 'Note'].forEach((h, j) => { const c = ws.getCell(3, j + 1); c.value = h; c.font = { bold: true }; ws.getColumn(j + 1).width = j === 7 ? 30 : 15; });
    const col = { any: 'C', flex: 'D', nr: 'E' }[$('pBasis').value];
    P.rows.forEach((r, i) => {
      const n = i + 4, m = marketOf(r);
      ws.getRow(n).values = [r.checkin, r.nights, r.any && r.any.total, r.flex && r.flex.total, r.nr && r.nr.total, r.ours === '' ? null : Number(r.ours), null, r.note];
      for (const c of ['C', 'D', 'E', 'F']) ws.getCell(c + n).numFmt = '#,##0.00';
      ws.getCell('F' + n).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
      ws.getCell('G' + n).value = { formula: 'IF(AND(N(F' + n + ')>0,N(' + col + n + ')>0),F' + n + '/' + col + n + '-1,"")', result: AP.diffPct(Number(r.ours), m && m.total) ?? '' };
      ws.getCell('G' + n).numFmt = '+0.0%;-0.0%;0.0%';
    });
    ws.getCell('F14').value = 'Average'; ws.getCell('G14').value = { formula: 'IFERROR(AVERAGE(G4:G13),"")' }; ws.getCell('G14').numFmt = '+0.0%;-0.0%;0.0%';
  }
  async function save_(wb, name) {
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = name.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim() + '.xlsx';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $('pDl').onclick = () => { const wb = new ExcelJS.Workbook(); priceSheet(wb); save_(wb, 'Price check ' + P.prop); };
  $('dl').onclick = () => {
    if (!R) return;
    const wb = new ExcelJS.Workbook(), i = R.inc;
    addSheet(wb, 'Summary', [['Action plan: ' + scopeName(R.scope), [['Action', r => r.title], ['Result', r => r.big], ['Detail', r => r.small]], summary()]]);
    const s = i.cancel && planNow();
    if (s) addSheet(wb, 'Cancellations', [['Result', [['Measure', r => r[0]], ['Value', r => r[1]]], [['Rate today', pct(s.today, 1)], ['Achievable rate', pct(s.rate, 1)], ['Revenue given up', eur(s.lost)], ['Maximum stay', s.maxStay ? s.maxStay + ' nights' : 'no limit']]], ['Flexible rate to close', T.closures, closureRows(s)]]);
    if (i.lost && R.lost) addSheet(wb, 'Lost hotels', [['Re-sign or replace', T.lost, R.lost]]);
    if (i.sign && R.sign) addSheet(wb, 'New hotels', [['Prospects to sign', T.sign, R.sign.list]]);
    if (i.sign && R.sign && R.towns.length) addSheet(wb, 'New towns', [['Towns where you have no hotel yet', T.towns, R.towns]]);
    if (i.quiet) addSheet(wb, 'Quiet hotels', [['Quiet hotels', T.quiet, R.quiet]]);
    if (i.declining) addSheet(wb, 'Declining hotels', [[periodNote(R.declining.w), T.declining, R.declining.list]]);
    if (i.clients) addSheet(wb, 'Falling clients', [[periodNote(R.clients.w), T.drop('Client'), R.clients.list]]);
    if (i.offers) addSheet(wb, 'Best offers', [['By kind of offer', T.offerKinds(R.scope.type === 'property'), R.offers.kinds], ['Top 30 offers by name', T.offerTop, R.offers.top]]);
    if (i.avail && R.avail) addSheet(wb, 'Availability', [['Days open per property', T.perProp, R.avail.perProp], ['Properties open each day', T.daily, R.avail.daily], ['Live hotels not in the report', [['Property', r => r.prop], ['City', r => r.city]], R.avail.missing]]);
    if (i.demand && R.demand && R.demand.selling) addSheet(wb, 'Demand', [['Gaps against ' + R.demand.area, T.missing, R.demand.missing], ['Rates booked by stay month', T.rates, R.demand.rates], ...R.demand.dims.map(d => [d.title, T.dim, d.rows])]);
    if (R.scope.type === 'property') priceSheet(wb);
    save_(wb, 'Action plan ' + scopeName(R.scope));
  };
})();
