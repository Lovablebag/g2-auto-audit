/* Action Plan engine. Pure functions (no DOM), so the same code runs in the page and in tests. */
(function (root) {
  const DAY = 86400000;
  const ms = s => Date.parse(s + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (s, n) => iso(ms(s) + n * DAY);
  const clean = v => String(v == null ? '' : v).trim();

  /* ---------- reading rows ---------- */
  // dd/mm/yyyy (or mm/dd when the file shows it) becomes ISO, same rule as the rest of the app.
  function fixDates(rows, cols) {
    const re = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/;
    for (const c of cols) {
      let first12 = false, second12 = false;
      for (const r of rows) { const m = re.exec(clean(r[c])); if (m) { if (+m[1] > 12) first12 = true; if (+m[2] > 12) second12 = true; } }
      const mdy = second12 && !first12;
      for (const r of rows) {
        const v = r[c];
        if (v instanceof Date) { r[c] = iso(v.getTime() + 12 * 3600000); continue; }
        const m = re.exec(clean(v));
        if (m) r[c] = m[3] + '-' + String(mdy ? m[1] : m[2]).padStart(2, '0') + '-' + String(mdy ? m[2] : m[1]).padStart(2, '0');
        else r[c] = clean(v).slice(0, 10);
      }
    }
    return rows;
  }

  function detectKind(name, headers) {
    const h = new Set(headers.map(clean)), n = name.toLowerCase();
    if (h.has('Booking ID') && h.has('Property')) return 'sales';
    if (h.has('Date') && h.has('Available') && h.has('Property')) return 'avail';
    if (h.has('RP Code')) return 'rateplans';
    if (h.has('Offer Code')) return 'offers';
    if (/daily.creations/.test(n)) return 'sales';
    return null;
  }

  // Kind of an offer. Opaque, Mobile and Non-refundable only replace a rate plan when they stand alone.
  // What the name says after the code wins; the code ("EB1: Non-Ref") is used when the name gives no kind.
  const RATE_ONLY = 'Rate plan substitute';
  const KINDS = [
    ['Early Booking', /early|\bebd|\bwinter ebd/, /^(eb|ebd|ebo|ebop|early|opebd|ebdnrf)(?![a-z])/],
    ['Last Minute', /last ?min/, /^(lm|lastm|lmfs)(?![a-z])/],
    ['Long Stay', /long ?stay|min(imum)?\.? ?stay|mlos|mnlos|\blos(?![a-z])|\blos\d|\d ?nights? offer|\bstay \d/, /^(ls|los|mlos|wlos|minstay|mnlos|mobls)(?![a-z])/],
    ['Flash Sale', /flash|black friday|\bsale\b|\bsales\b/, /^(fs|wfs|bf|sfs|fssp|fssum|sumfs|spfs|exfs)(?![a-z])/],
    ['Free Night', /free ?nights?/, /^$/]
  ];
  const MODS = [['Opaque', /opaque|\bopq|\bop\b|\bopa?que/, /^(op|opq|mobopq|opaque)(?![a-z])|opq$|^ebop/], ['Mobile', /mobile|\bmob\b/, /^mob/]];
  const PLAIN_RATE = /non.?ref\w*|\boff\b|\bok\b|\bpackage\b|\buk\b|\bnrf|\bnr\b|opaque|\bopq\b|\bop\b|mobile|\bmob\b|\bdeal\b|\bdiscount\b|\boffer\b|\brate\b|\boapque\b|\d+ ?%|[&+,.\-/()]/g;
  function offerGroup(offer, type) {
    offer = clean(offer);
    if (!offer) return 'No offer';
    const cut = offer.indexOf(':');
    const code = (cut < 0 ? offer : offer.slice(0, cut)).trim().toLowerCase(), label = (cut < 0 ? offer : offer.slice(cut + 1)).toLowerCase();
    let kinds = KINDS.filter(k => k[1].test(label)).map(k => k[0]);
    if (!kinds.length) kinds = KINDS.filter(k => k[2].test(code)).map(k => k[0]);
    if (!kinds.length && KINDS.some(k => k[0] === type)) kinds = [type];
    // every code starting with FS is a flash sale
    if (code.startsWith('fs') && !kinds.includes('Flash Sale')) kinds = KINDS.map(k => k[0]).filter(k => k === 'Flash Sale' || kinds.includes(k));
    let mods = MODS.filter(m => m[1].test(label)).map(m => m[0]);
    if (!mods.length) mods = MODS.filter(m => m[2].test(code)).map(m => m[0]);
    if (!kinds.length) {
      // nothing but rate conditions ("Mobile & Opaque", "non refundable deal") is not a promotion
      if (type === 'Opaque') return RATE_ONLY; // name says nothing, the data says it is opaque
      const rate = mods.length || /non.?ref|\bnrf|\bnr\b/.test(code + ' ' + label);
      if (rate && !label.replace(PLAIN_RATE, ' ').trim()) return RATE_ONLY;
      kinds = ['Other promotion'];
    }
    return kinds.concat(mods).join(' + ');
  }

  const offerCode = offer => clean(offer).split(':')[0].trim().toUpperCase();
  /* Daily Creations rarely fills Offer Type: take it from Offer Details (same hotel and code, then the same
     code elsewhere when it nearly always means one type), and only then guess from the offer's name. */
  function classifyOffers(data) {
    const exact = new Map(), byCode = new Map();
    for (const o of data.offers) {
      const code = clean(o.code).toUpperCase();
      if (!code || !o.type) continue;
      exact.set(o.prop + '\u0001' + code, o.type);
      let m = byCode.get(code); if (!m) byCode.set(code, m = new Map());
      m.set(o.type, (m.get(o.type) || 0) + 1);
    }
    const common = new Map();
    for (const [code, m] of byCode) {
      const total = [...m.values()].reduce((a, b) => a + b, 0), top = [...m].sort((a, b) => b[1] - a[1])[0];
      if (top[1] / total >= 0.8) common.set(code, top[0]);
    }
    for (const r of data.sales) {
      if (!r.offer || r.offerType) continue;
      const code = offerCode(r.offer), t = exact.get(r.prop + '\u0001' + code) || common.get(code);
      if (t) r.group = offerGroup(r.offer, t);
    }
  }

  // Contracts we manage: all Margin and Static, and Dynamic only when it comes from HyperGuest or SynXis.
  const managed = r => !/^dynamic/i.test(clean(r['Contract'])) || /hyperguest|synxis/i.test(clean(r['Connection']) + ' ' + clean(r['Source']));

  /* One compact object per room line. Returns null for unusable rows. */
  function saleRow(r) {
    const prop = clean(r['Property']), created = clean(r['Created (UTC)']).slice(0, 10), status = clean(r['Status']);
    if (!prop || !/^\d{4}-\d{2}-\d{2}$/.test(created) || status === 'Error') return null;
    const cost = Number(r['Cost']) || 0, curr = (clean(r['Curr']) || 'EUR').toUpperCase();
    const lead = clean(r['Lead Time']);
    return {
      id: clean(r['Booking ID']), created, ci: clean(r['Check-In']).slice(0, 10), nights: Number(r['Nights']) || 0,
      country: clean(r['Country']), mc: clean(r['Master City']), city: clean(r['City']), prop, chain: clean(r['Chain']),
      owner: clean(r['Contract Owner']), client: clean(r['Client Name']) || 'Unknown', mkt: clean(r['Source Market']) || 'Unknown',
      meal: clean(r['Meal Basis']) || 'Unknown', offer: clean(r['Offer']), group: offerGroup(clean(r['Offer']), clean(r['Offer Type'])), offerType: clean(r['Offer Type']),
      rating: clean(r['Rating']), contract: clean(r['Contract']),
      channel: clean(r['Channel']) || 'Unknown', dist: clean(r['Distribution Type']) || 'Unknown', pax: clean(r['Passengers']) || 'Unknown',
      lead: lead === '' || isNaN(Number(lead)) ? null : Number(lead), nr: /^y/i.test(clean(r['Non-Refundable'])),
      canc: status === 'Cancelled', eur: curr === 'EUR' && cost < 50000 ? cost : 0, rawCost: cost, curr
    };
  }

  /* ---------- scope ---------- */
  const ALL_BRANDS = ' (all brands)';
  function chainMatch(want, chain) {
    if (!want.endsWith(ALL_BRANDS)) return chain === want;
    const parent = want.slice(0, -ALL_BRANDS.length);
    return chain === parent || chain.startsWith(parent + ' - ');
  }
  // scope = {type:'area', country, mc, city} | {type:'property', value} | {type:'chain', value}
  function inScope(scope, p) {
    if (scope.type === 'property') return p.prop === scope.value;
    if (scope.type === 'chain') return chainMatch(scope.value, p.chain);
    if (scope.type === 'owner') return p.owner === scope.value;
    return (!scope.country || p.country === scope.country) && (!scope.mc || p.mc === scope.mc) && (!scope.city || p.city === scope.city);
  }

  /* One record per property, merged from every file. */
  function properties(data) {
    const map = new Map();
    const add = (r) => {
      if (!r.prop) return null;
      let p = map.get(r.prop);
      if (!p) map.set(r.prop, p = { prop: r.prop, country: '', mc: '', city: '', chain: '', owner: '', rating: '', contract: '', status: '', inSales: false, inAvail: false, ratePlanLive: false });
      for (const k of ['country', 'mc', 'city', 'chain', 'owner', 'rating']) if (!p[k] && r[k]) p[k] = r[k];
      return p;
    };
    for (const r of data.sales) { const p = add(r); if (p) p.inSales = true; }
    for (const r of data.avail) { const p = add(r); if (p) p.inAvail = true; }
    for (const r of data.rateplans) { const p = add(r); if (!p) continue; if (r.live) p.ratePlanLive = true; if (r.status && p.status !== 'Live') p.status = r.status; if (r.contract) p.contract = r.contract; }
    for (const r of data.offers) add(r);
    // hotels without a direct contract take the contract type of their sales
    for (const r of data.sales) { const p = map.get(r.prop); if (p && !p.contract && r.contract) p.contract = r.contract; }
    // contract owner: the current one (rate plans, availability, offers), else the one on the latest booking
    const current = new Map(), latest = new Map(), name = v => String(v || '').replace(/\s+/g, ' ').trim();
    for (const list of [data.offers, data.avail, data.rateplans]) for (const r of list) if (name(r.owner)) current.set(r.prop, name(r.owner));
    for (const r of data.sales) if (name(r.owner) && (!latest.has(r.prop) || r.created >= latest.get(r.prop).created)) latest.set(r.prop, r);
    for (const p of map.values()) p.owner = current.get(p.prop) || (latest.has(p.prop) ? name(latest.get(p.prop).owner) : '');
    // Rate Plan and Offer Details have no Master City: take it from another hotel in the same city
    const mcOf = new Map();
    for (const p of map.values()) if (p.mc) mcOf.set(p.country + '|' + p.city, p.mc);
    for (const p of map.values()) if (!p.mc) p.mc = mcOf.get(p.country + '|' + p.city) || '';
    return map;
  }
  function liveBasis(data) { return data.rateplans.length ? 'Rate Plan report (status Live)' : data.avail.length ? 'Availability report' : 'Sales files only'; }
  function isLive(data, p) { return data.rateplans.length ? p.ratePlanLive : data.avail.length ? p.inAvail : p.inSales; }

  /* ---------- helpers ---------- */
  function span(data) {
    let min = '9999', max = '0000';
    for (const r of data.sales) { if (r.created < min) min = r.created; if (r.created > max) max = r.created; }
    return { min, max };
  }
  // Recent window against the same days last year; previous window when the files do not reach back that far.
  function windows(data, days) {
    const { min, max } = span(data);
    const cur = [addDays(max, -(days - 1)), max];
    let prev = [addDays(cur[0], -364), addDays(cur[1], -364)], label = 'same days last year';
    if (min > prev[0]) {
      prev = [addDays(cur[0], -days), addDays(cur[0], -1)]; label = 'previous ' + days + ' days';
      if (min > prev[0]) label += ' (the files do not cover all of it)';
    }
    return { cur, prev, label };
  }
  const within = (d, w) => d >= w[0] && d <= w[1];
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  function group(rows, key) { const m = new Map(); for (const r of rows) { const k = typeof key === 'function' ? key(r) : r[key]; let a = m.get(k); if (!a) m.set(k, a = []); a.push(r); } return m; }
  const isInternal = c => /G2/i.test(c);

  /* ---------- availability (room counts ignored: a date is open or not) ---------- */
  function availability(data, scope, opts) {
    if (!data.avail.length) return null;
    let first = '9999', last = '0000';
    for (const r of data.avail) { if (r.date < first) first = r.date; if (r.date > last) last = r.date; }
    const start = opts.today > first ? opts.today : first;
    const end = [addDays(start, opts.horizon - 1), last].sort()[0];
    const days = Math.max(0, Math.round((ms(end) - ms(start)) / DAY) + 1);
    const props = properties(data);
    const open = new Map();      // property -> Set of open dates
    for (const r of data.avail) {
      const p = props.get(r.prop);
      if (!p || !inScope(scope, p) || !isLive(data, p)) continue;
      let s = open.get(r.prop); if (!s) open.set(r.prop, s = new Set());
      if (r.open && r.date >= start && r.date <= end) s.add(r.date);
    }
    const daily = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(start, i);
      let n = 0; for (const s of open.values()) if (s.has(d)) n++;
      daily.push({ date: d, open: n, total: open.size, share: open.size ? n / open.size : 0 });
    }
    const perProp = [...open].map(([prop, s]) => ({ prop, city: props.get(prop).city, openDays: s.size, days, share: days ? s.size / days : 0 }))
      .sort((a, b) => a.share - b.share || a.prop.localeCompare(b.prop));
    const missing = [...props.values()].filter(p => inScope(scope, p) && isLive(data, p) && !p.inAvail).map(p => ({ prop: p.prop, city: p.city }));
    return { start, end, days, asked: opts.horizon, daily, perProp, missing, avg: perProp.length && days ? sum(perProp, x => x.share) / perProp.length : 0 };
  }

  /* ---------- quiet and declining hotels ---------- */
  function liveOffers(data, asOf) {
    const m = new Map();
    for (const o of data.offers) {
      if (o.live === false || (o.bookTo && o.bookTo < asOf) || (o.travelTo && o.travelTo < asOf)) continue;
      let a = m.get(o.prop); if (!a) m.set(o.prop, a = []); a.push(o);
    }
    return m;
  }

  // What our own data shows about a quiet hotel, compared with the other hotels of its city
  // (of its master city when fewer than 3 other hotels of the city sold).
  const RATE_GAP = 0.1, MIN_RATE_RN = 10;
  const isPromo = group => group !== 'No offer' && group !== RATE_ONLY;
  function areaFinder(data, props, from) {
    const recent = data.sales.filter(r => !r.canc && r.created >= from), cache = new Map();
    const by = { city: group(recent, r => { const p = props.get(r.prop); return p.city ? p.country + '|' + p.city : ''; }), mc: group(recent, r => { const p = props.get(r.prop); return p.mc ? p.country + '|' + p.mc : ''; }) };
    const describe = rows => {
      const hotels = group(rows, r => r.prop), clients = new Map(), kinds = new Map();
      for (const r of rows) {
        if (!isInternal(r.client) && r.client !== 'Unknown') clients.set(r.client, (clients.get(r.client) || 0) + r.nights);
        if (isPromo(r.group) && !r.group.startsWith('Other promotion')) kinds.set(r.group, (kinds.get(r.group) || 0) + r.nights);
      }
      const top = m => [...m].sort((a, b) => b[1] - a[1]).map(x => x[0]);
      return { rows, hotels, clients: top(clients).slice(0, 5), kind: top(kinds)[0] || '' };
    };
    return p => {
      for (const level of ['city', 'mc']) {
        const key = p.country + '|' + p[level], rows = p[level] ? by[level].get(key) : null;
        if (!rows) continue;
        let a = cache.get(level + key); if (!a) cache.set(level + key, a = describe(rows));
        if (a.hotels.size - (a.hotels.has(p.prop) ? 1 : 0) >= 3) return { ...a, name: p[level] };
      }
      return null;
    };
  }
  // Where our hotels are, from their own entry in the hotel directory (matched by name within the town).
  function positions(data, hotels) {
    const towns = group(hotels.filter(h => h.lat && h.lng), h => plain(h.country) + '|' + townKey(h.city)), cache = new Map(), out = new Map();
    for (const p of properties(data).values()) {
      const key = plain(p.country) + '|' + townKey(p.city);
      if (!p.city || !towns.has(key)) continue;
      let list = cache.get(key); if (!list) cache.set(key, list = towns.get(key).map(h => ({ h, t: tokens(h.name, p.city) })));
      const t = tokens(p.prop, p.city);
      let best = null;
      for (const x of list) { const j = likeness(t, x.t).j; if (j >= 0.8 && (!best || j > best.j)) best = { j, h: x.h }; }
      if (best) out.set(p.prop, { lat: best.h.lat, lng: best.h.lng });
    }
    return out;
  }
  // Peers of a quiet hotel: same stars, nearest ring that has enough of them, same meal basis and stay months.
  const RINGS = [2, 5], MIN_PEERS = 5, MIN_TOWN_PEERS = 3, MIN_PEER_RN = 5;
  const byMeal = rows => {
    const m = new Map();
    for (const r of rows) { let x = m.get(r.meal); if (!x) m.set(r.meal, x = { e: 0, n: 0 }); x.e += r.eur; x.n += r.nights; }
    return m;
  };
  function rateFinder(data, props, from, where) {
    const sold = group(data.sales.filter(r => !r.canc && r.created >= from && r.eur > 0 && r.nights > 0), r => r.prop);
    const pools = group([...sold.keys()].map(n => props.get(n)), p => p.country + '|' + (p.mc || p.city));
    return p => {
      const own = sold.get(p.prop) || [];
      if (sum(own, r => r.nights) < MIN_RATE_RN) return { note: 'Too few bookings to compare' };
      const months = new Set(own.map(r => r.ci.slice(0, 7))), mine = byMeal(own), here = where.get(p.prop);
      const all = sum(own, r => r.nights), peers = [];
      for (const q of pools.get(p.country + '|' + (p.mc || p.city)) || []) {
        if (q.prop === p.prop || (p.rating && q.rating !== p.rating)) continue;
        const theirs = byMeal(sold.get(q.prop).filter(r => months.has(r.ci.slice(0, 7))));
        // rate against this peer, meal basis by meal basis, weighted by our hotel's own mix
        let a = 0, b = 0, covered = 0, peerRn = 0;
        for (const [meal, m] of mine) { const t = theirs.get(meal); if (!t) continue; a += m.e; b += m.n * (t.e / t.n); covered += m.n; peerRn += t.n; }
        if (covered < all / 2 || peerRn < MIN_PEER_RN) continue;
        const there = where.get(q.prop);
        peers.push({ name: q.prop, ratio: a / b, d: here && there ? km(here, there) : null, sameTown: townKey(q.city) === townKey(p.city) });
      }
      let used = null, label = '';
      for (const ring of RINGS) {
        const near = peers.filter(x => x.d != null && x.d <= ring);
        if (near.length >= MIN_PEERS) { used = near; label = 'within ' + ring + ' km'; break; }
      }
      if (!used) {
        const town = peers.filter(x => x.sameTown);
        if (town.length >= MIN_TOWN_PEERS) { used = town; label = 'in ' + p.city; }
        else if (peers.length >= MIN_TOWN_PEERS && p.mc) { used = peers; label = 'in the ' + p.mc + ' area'; }
      }
      if (!used) return { note: 'Too few comparable hotels' };
      const closest = used.filter(x => x.d != null).sort((x, y) => x.d - y.d).slice(0, 3).map(x => x.name + ' (' + x.d.toFixed(1) + ' km)').join(', ');
      return { gap: median(used.map(x => x.ratio)) - 1, peers: used.length, label: (p.rating ? p.rating + ', ' : '') + label + (here ? '' : ' (hotel not located)'), closest };
    };
  }
  function quiet(data, scope, opts) {
    const { max } = span(data), from = addDays(max, -364);
    const props = properties(data), by = group(data.sales, 'prop'), offers = liveOffers(data, max);
    const av = availability(data, scope, opts), share = new Map(av ? av.perProp.map(x => [x.prop, x.share]) : []);
    const areaOf = areaFinder(data, props, from), rateOf = rateFinder(data, props, from, opts.positions || new Map());
    const planPromo = new Set(data.rateplans.filter(r => r.live && r.active !== false && r.offerType && !/opaque|mobile|non.?ref/i.test(r.offerType)).map(r => r.prop));
    const out = [];
    for (const p of props.values()) {
      if (!inScope(scope, p) || !isLive(data, p)) continue;
      const rows = by.get(p.prop) || [];
      const net = rows.filter(r => !r.canc && r.created >= from);
      const rn = sum(net, r => r.nights);
      if (rn >= opts.quietRn) continue;
      const a = share.has(p.prop) ? share.get(p.prop) : null, area = areaOf(p);
      const rate = rateOf(p), rateGap = rate.gap == null ? null : rate.gap;
      const promos = (offers.get(p.prop) || []).filter(o => isPromo(offerGroup(o.name || o.code, o.type)));
      const hasPromo = promos.length > 0 || planPromo.has(p.prop) || net.some(r => isPromo(r.group));
      const promoKnown = data.offers.length > 0;
      const booked = new Set(net.map(r => r.client));
      const missing = area ? area.clients.filter(c => !booked.has(c)).slice(0, 3) : [];
      const promotion = hasPromo ? 'Has a promotion' : !promoKnown ? 'Unknown (no offers file)' : 'None live' + (area && area.kind ? '. ' + area.kind + ' sells best in ' + area.name : '');
      let todo;
      if (a != null && a < 0.5) todo = 'Open availability (open ' + Math.round(a * 100) + '% of days)';
      else if (!rows.length) todo = 'Never sold: check mapping, then rates';
      else if (rateGap != null && rateGap >= RATE_GAP) todo = 'Review rates (' + Math.round(rateGap * 100) + '% above ' + rate.peers + ' peers)';
      else if (promoKnown && !hasPromo) todo = 'Load a promotion' + (area && area.kind ? ': ' + area.kind : '');
      else if (missing.length) todo = 'Push to ' + missing[0];
      else todo = 'No clear cause in our data';
      out.push({ prop: p.prop, city: p.city, chain: p.chain, owner: p.owner, rn, value: sum(net, r => r.eur), last: rows.reduce((m, r) => !r.canc && r.created > m ? r.created : m, ''), openShare: a,
        rateGap, peers: rate.peers || null, peerGroup: rate.label || rate.note, closest: rate.closest || '', promotion, missing: missing.join(', '), todo });
    }
    return out.sort((a, b) => b.rn - a.rn || a.prop.localeCompare(b.prop));
  }

  /* ---------- lost contracts: sold on a direct contract, but no rates going forward ---------- */
  function lost(data, scope, opts, prospects) {
    if (!data.rateplans.length) return null;
    const { max } = span(data), from = addDays(max, -364), soon = addDays(max, 90);
    const props = properties(data), stats = new Map();
    for (const r of data.sales) {
      if (r.canc || r.created < from) continue;
      let s = stats.get(r.prop);
      if (!s) stats.set(r.prop, s = { rn: 0, value: 0, eurRn: 0, directRn: 0, dynRn90: 0, clients: new Map(), last: '' });
      s.rn += r.nights; s.value += r.eur; if (r.eur > 0) s.eurRn += r.nights;
      if (r.contract !== 'Dynamic') { s.directRn += r.nights; if (r.created > s.last) s.last = r.created; }
      else if (r.created >= addDays(max, -89)) s.dynRn90 += r.nights;
      if (!isInternal(r.client)) s.clients.set(r.client, (s.clients.get(r.client) || 0) + r.nights);
    }
    // latest end date of each hotel's live rates ('' = at least one is open-ended)
    const ends = new Map();
    for (const r of data.rateplans) {
      if (!r.live || r.active === false) continue;
      const cur = ends.get(r.prop);
      if (cur === '') continue;
      ends.set(r.prop, !r.validTo ? '' : !cur || r.validTo > cur ? r.validTo : cur);
    }
    const statusOf = p => {
      if (!p.ratePlanLive) return p.status === 'Held' ? 'Contract held' : p.status && p.status !== 'Live' ? 'Contract ' + p.status.toLowerCase() : 'No current rates';
      const e = ends.get(p.prop);
      return e && e <= soon ? 'Rates end ' + e : '';
    };
    // substitutes come only from the uploaded prospect list, never from hotels already signed
    const fresh = prospects && prospects.length ? newHotels(data, { type: 'area' }, prospects).list.filter(x => !x.check) : null;
    const citiesOfMc = new Map();
    for (const p of props.values()) if (p.mc) { let c = citiesOfMc.get(p.country + '|' + p.mc); if (!c) citiesOfMc.set(p.country + '|' + p.mc, c = new Set([plain(p.mc)])); c.add(plain(p.city)); }
    const located = locator(prospects || []);
    const byCountry = group(fresh || [], x => plain(x.country));
    const out = [];
    for (const p of props.values()) {
      const s = stats.get(p.prop);
      if (!inScope(scope, p) || !s || s.directRn < opts.lostRn) continue;
      const status = statusOf(p);
      if (!status) continue;
      const subs = fresh ? substitutes(p, (byCountry.get(plain(p.country)) || []).concat(plain(p.country) ? byCountry.get('') || [] : []), citiesOfMc.get(p.country + '|' + p.mc), located(p)) : [];
      const none = fresh ? 'No matching prospect' : 'No prospect source';
      out.push({ prop: p.prop, city: p.city, chain: p.chain, owner: p.owner, stars: p.rating, status, rn: s.rn, value: s.value, adr: s.eurRn ? s.value / s.eurRn : 0, last: s.last, dynRn90: s.dynRn90,
        topClients: [...s.clients].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0] + ' (' + x[1] + ' RN)').join(', '),
        subs, sub1: subs[0] ? subText(subs[0]) : none, sub2: subText(subs[1]), sub3: subText(subs[2]),
        todo: status.startsWith('Rates end') ? 'Renew before the rates end' : 'Try to sign again, or sign a suggested substitute' });
    }
    return out.sort((a, b) => b.rn - a.rn || b.value - a.value);
  }
  const starsOf = v => { const m = /[1-5]/.exec(clean(v)); return m ? +m[0] : null; };
  // Same stars first (one apart next, more is left out), same city before master city, then the nearest, then the most reviewed.
  function substitutes(p, fresh, mcCities, here) {
    const mine = starsOf(p.rating), city = plain(p.city), country = plain(p.country);
    return fresh.map(x => {
      const c = plain(x.city), stars = starsOf(x.stars), d = here ? km(here, x) : null;
      const near = c === city ? 0 : (mcCities && mcCities.has(c)) || (d != null && d <= NEAR_KM) ? 1 : null;
      const gap = mine == null || stars == null ? null : Math.abs(mine - stars);
      if (near == null || (d != null && d > FAR_KM) || (x.country && plain(x.country) !== country) || gap > 1) return null;
      return { ...x, near, gap, km: d, order: (gap === 0 ? 0 : gap === 1 ? 1 : 2) * 2 + near };
    }).filter(Boolean).sort((a, b) => a.order - b.order || (a.km == null ? 1e9 : a.km) - (b.km == null ? 1e9 : b.km) || (b.reviews || 0) - (a.reviews || 0) || a.name.localeCompare(b.name)).slice(0, 3);
  }
  const subText = x => x ? x.name + ' (' + [x.city, x.stars ? (starsOf(x.stars) ? starsOf(x.stars) + ' star' : x.stars) : 'stars not given', x.km != null ? x.km.toFixed(1) + ' km' : '', x.chain, x.contact].filter(Boolean).join(', ') + ')' : '';

  // Compares two periods by property or by client and keeps the ones that dropped.
  function drops(data, rows, key, opts, w) {
    const out = [];
    for (const [name, list] of group(rows, key)) {
      const c = list.filter(r => !r.canc && within(r.created, w.cur)), p = list.filter(r => !r.canc && within(r.created, w.prev));
      const cr = sum(c, r => r.nights), pr = sum(p, r => r.nights);
      if (pr < opts.minPrevRn || cr > pr * (1 - opts.dropPct / 100)) continue;
      const sub = key === 'prop' ? 'client' : 'prop';
      const by = new Map();
      for (const r of p) if (!isInternal(r[sub])) by.set(r[sub], (by.get(r[sub]) || 0) + r.nights);
      for (const r of c) if (by.has(r[sub])) by.set(r[sub], by.get(r[sub]) - r.nights);
      const top = [...by].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
      out.push({ name, prevRn: pr, curRn: cr, lostRn: pr - cr, change: cr / pr - 1, prevValue: sum(p, r => r.eur), curValue: sum(c, r => r.eur), lostValue: sum(p, r => r.eur) - sum(c, r => r.eur), from: top.map(x => x[0] + ' (−' + x[1] + ' RN)').join(', ') });
    }
    return out.sort((a, b) => b.lostRn - a.lostRn || b.lostValue - a.lostValue);
  }

  function declining(data, scope, opts) {
    const props = properties(data), w = windows(data, opts.windowDays);
    const skip = new Set(quiet(data, scope, opts).map(x => x.prop));
    for (const x of lost(data, scope, opts) || []) if (!x.status.startsWith('Rates end')) skip.add(x.prop);
    const rows = data.sales.filter(r => { const p = props.get(r.prop); return inScope(scope, p) && !skip.has(r.prop); });
    const list = drops(data, rows, 'prop', opts, w);
    for (const x of list) { const p = props.get(x.name); x.contract = p.contract; x.status = p.ratePlanLive ? 'Live' : p.status || (p.contract === 'Dynamic' ? 'Dynamic' : 'No current rates'); if (!data.rateplans.length) x.status = ''; }
    return { w, list };
  }
  function clients(data, scope, opts) {
    const props = properties(data), w = windows(data, opts.windowDays);
    const rows = data.sales.filter(r => inScope(scope, props.get(r.prop)) && !isInternal(r.client) && r.client !== 'Unknown');
    return { w, list: drops(data, rows, 'client', opts, w) };
  }

  /* ---------- offers that sold best, by kind and by name (information, not instructions) ---------- */
  function offerReport(data, scope) {
    const props = properties(data), { max } = span(data), from = addDays(max, -364);
    const rows = data.sales.filter(r => !r.canc && r.created >= from);
    let pool, area = '', mine = null;
    if (scope.type === 'property') {
      // a property is shown against its city (its master city when fewer than 3 other hotels there sold)
      const me = props.get(scope.value);
      const inArea = k => rows.filter(r => { const p = props.get(r.prop); return p.country === me.country && p[k] === me[k]; });
      pool = me.city ? inArea('city') : []; area = me.city;
      if (new Set(pool.map(r => r.prop)).size < 4 && me.mc) { pool = inArea('mc'); area = me.mc; }
      mine = new Map();
      for (const r of rows) if (r.prop === me.prop) mine.set(r.group, (mine.get(r.group) || 0) + r.nights);
    } else pool = rows.filter(r => inScope(scope, props.get(r.prop)));
    const hotelRn = new Map();
    let total = 0, leftOut = 0, onOffer = 0;
    for (const r of pool) {
      total += r.nights; hotelRn.set(r.prop, (hotelRn.get(r.prop) || 0) + r.nights);
      if (r.group === RATE_ONLY) leftOut += r.nights; else if (r.group !== 'No offer') onOffer += r.nights;
    }
    const sold = pool.filter(r => r.group !== RATE_ONLY && r.group !== 'No offer');
    const line = list => {
      const rn = sum(list, r => r.nights), hotels = new Set(list.map(r => r.prop));
      const base = [...hotels].reduce((a, h) => a + hotelRn.get(h), 0);
      return { rn, share: total ? rn / total : 0, within: base ? rn / base : 0, hotels: hotels.size,
        lead: median(list.filter(r => r.lead != null).map(r => r.lead)), stay: median(list.map(r => r.nights)), value: sum(list, r => r.eur) };
    };
    const rank = (key, f) => [...group(sold, f)].map(([name, list]) => ({ [key]: name, ...line(list), kind: list[0].group, mine: mine ? mine.get(list[0].group) || 0 : null })).sort((a, b) => b.rn - a.rn || b.share - a.share);
    return { from, to: max, area, total, onOffer, leftOut, kinds: rank('kind', r => r.group), top: rank('name', r => r.offer + '\u0001' + r.group).slice(0, 30).map(x => ({ ...x, name: x.name.split('\u0001')[0] })) };
  }

  /* ---------- new hotels to sign, from an uploaded prospect list ---------- */
  const STOP = new Set(['hotel', 'hotels', 'the', 'resort', 'and', 'by', 'spa', 'a', 'di', 'de', 'la', 'le', 'il']);
  const plain = s => clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function tokens(name, city) {
    const c = new Set(plain(city).split(/[^\p{L}\p{N}]+/u));
    const all = plain(name).split(/[^\p{L}\p{N}]+/u).filter(t => t && !STOP.has(t));
    const t = all.filter(x => !c.has(x));
    return new Set(t.length ? t : all);
  }
  function likeness(a, b) {
    let n = 0; for (const t of a) if (b.has(t)) n++;
    if (!n) return { j: 0, inside: false };
    return { j: n / (a.size + b.size - n), inside: n === Math.min(a.size, b.size) };
  }
  function prospectColumns(headers) {
    const find = (...res) => { for (const re of res) { const h = headers.find(x => re.test(clean(x))); if (h) return h; } return null; };
    return {
      name: find(/^(hotel|property)( name)?$/i, /hotel.?name|property.?name/i, /^name$/i, /hotel|property|struttura/i),
      city: find(/^(city|città|citta|ville)$/i, /city|citt/i), country: find(/country|paese|nazione/i),
      chain: find(/chain|catena|brand|group/i), stars: find(/star|rating|categor|stelle/i), contact: find(/e-?mail|contact|phone|website/i)
    };
  }
  // A prospect goes to the owner of our nearest hotel (within 15 km), otherwise to the owner with most hotels in its town.
  function ownerFinder(props, where) {
    const towns = new Map();
    for (const p of props) {
      if (!p.owner || !p.city) continue;
      const k = plain(p.country) + '|' + townKey(p.city); let t = towns.get(k); if (!t) towns.set(k, t = { n: new Map(), at: [] });
      t.n.set(p.owner, (t.n.get(p.owner) || 0) + 1); if (where.has(p.prop)) t.at.push(where.get(p.prop));
    }
    const located = group(props.filter(p => p.owner && where.has(p.prop)).map(p => ({ owner: p.owner, country: plain(p.country), ...where.get(p.prop) })), 'country');
    return x => {
      let best = null, bd = NEAR_KM;
      if (x.lat && x.lng) for (const h of located.get(plain(x.country)) || []) {
        if (Math.abs(h.lat - x.lat) > 0.14) continue;
        const d = km(h, x); if (d != null && d <= bd) { bd = d; best = h.owner; }
      }
      if (best) return best;
      const t = towns.get(plain(x.country) + '|' + townKey(x.city));
      if (!t || (x.lat && t.at.length && t.at.every(h => km(h, x) > FAR_KM))) return '';
      return [...t.n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    };
  }
  function newHotels(data, scope, prospects, where) {
    if (!prospects.length || scope.type === 'property') return null;
    const props = [...properties(data).values()];
    const cities = new Set(props.filter(p => inScope(scope, p)).map(p => plain(p.city)));
    const mine = props.map(p => ({ p, city: plain(p.city), t: tokens(p.prop, p.city) }));
    const { max } = span(data), from = addDays(max, -364);
    const byCityName = group(mine, m => m.city);
    const demand = new Map();
    for (const r of data.sales) if (!r.canc && r.created >= from) demand.set(plain(r.city), (demand.get(plain(r.city)) || 0) + r.nights);
    const count = new Map();
    for (const m of mine) if (m.city) count.set(townKey(m.city), (count.get(townKey(m.city)) || 0) + 1);
    const around = scope.mc ? props.filter(p => inScope(scope, p)).map(locator(prospects)).filter(Boolean) : [];
    const nearby = x => around.some(h => { const d = km(h, x); return d != null && d <= NEAR_KM; });
    const spots = scope.mc ? around : scope.city ? props.filter(p => inScope(scope, p)).map(locator(prospects)).filter(Boolean) : [];
    const mid = k => spots.map(s => s[k]).sort((a, b) => a - b)[spots.length >> 1];
    const centre = spots.length ? { lat: mid('lat'), lng: mid('lng') } : null;
    const namesake = x => !!centre && km(centre, x) > FAR_KM;
    const ownerOf = scope.type === 'owner' ? ownerFinder(props, where || new Map()) : null;
    const out = [], seen = new Set();
    let have = 0;
    for (const x of prospects) {
      const city = plain(x.city), country = plain(x.country);
      if (scope.type === 'chain') { const c = plain(scope.value); if (!plain(x.chain).includes(c) && !plain(x.name).includes(c)) continue; }
      else if (ownerOf) { if (ownerOf(x) !== scope.value) continue; }
      else if (scope.city) { if (city !== plain(scope.city)) continue; }
      else if (scope.mc) { if (!cities.has(city) && city !== plain(scope.mc) && !nearby(x)) continue; }
      else if (scope.country) { if (country ? country !== plain(scope.country) : !cities.has(city)) continue; }
      if (namesake(x)) continue;
      const key = plain(x.name) + '|' + city; if (seen.has(key)) continue; seen.add(key);
      const t = tokens(x.name, x.city);
      let best = null;
      for (const m of city ? (byCityName.get(city) || []).concat(byCityName.get('') || []) : mine) {
        const l = likeness(t, m.t), score = l.j + (l.inside ? 0.01 : 0);
        if (l.j && (!best || score > best.score)) best = { ...l, score, prop: m.p.prop };
      }
      if (best && best.j >= 0.8) { have++; continue; }
      const check = best && (best.j >= 0.5 || best.inside);
      out.push({ ...x, status: check ? 'Check: may be ' + best.prop : 'New', check: !!check, cityRn: demand.get(city) || 0, ourHotels: count.get(townKey(x.city)) || 0 });
    }
    out.sort((a, b) => a.check - b.check || b.cityRn - a.cityRn || String(b.stars || '').localeCompare(String(a.stars || '')) || (b.reviews || 0) - (a.reviews || 0) || a.name.localeCompare(b.name));
    return { list: out, have };
  }

  // Countries to load from the hotel directory: those of the selection and of its lost hotels.
  function directoryCountries(data, scope, lostList) {
    const props = properties(data), out = new Set();
    for (const p of props.values()) if (p.country && inScope(scope, p)) out.add(p.country);
    for (const x of lostList || []) { const p = props.get(x.prop); if (p.country) out.add(p.country); }
    return [...out].sort();
  }
  // Coordinates of our hotels, taken from their own entry in the directory (matched by name within the city).
  function locator(prospects) {
    const listed = group(prospects.filter(x => x.lat), x => plain(x.city));
    return p => {
      const t = tokens(p.prop, p.city);
      return (listed.get(plain(p.city)) || []).find(x => likeness(t, tokens(x.name, x.city)).j >= 0.8) || null;
    };
  }
  // Towns in the prospect list where we have no hotel at all.
  function newTowns(list) {
    const towns = group(list.filter(x => !x.check && !x.ourHotels && x.city), x => plain(x.country) + '|' + plain(x.city));
    return [...towns.values()].map(l => {
      const best = l.reduce((a, b) => (b.reviews || 0) > (a.reviews || 0) || ((b.reviews || 0) === (a.reviews || 0) && (starsOf(b.stars) || 0) > (starsOf(a.stars) || 0)) ? b : a);
      return { city: l[0].city, cityCode: l[0].cityCode || '', country: l[0].country, hotels: l.length, upper: l.filter(x => starsOf(x.stars) >= 4).length, best: best.name };
    }).sort((a, b) => b.hotels - a.hotels || a.city.localeCompare(b.city));
  }
  // "Saint-Ouen-sur-Seine" in our files is "Saint-Ouen" in the directory: compare towns without the river part.
  const townKey = s => plain(s).replace(/[-'’.]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ sur .+$/, '');
  // Public city code (UN/LOCODE). table = [[code, name, lat, lng]] for one country; spot = where the town's hotels are.
  function codeFinder(table) {
    const exact = group(table, e => plain(e[1]).replace(/[-'’.]/g, ' ').replace(/\s+/g, ' ').trim()), loose = group(table, e => townKey(e[1]));
    return (name, spot) => {
      const key = plain(name).replace(/[-'’.]/g, ' ').replace(/\s+/g, ' ').trim();
      let found = exact.get(key) || loose.get(townKey(name)) || [];
      if (spot) {
        // among namesakes take the nearest; one that is far away is another town
        const near = found.map(e => ({ e, d: e[2] == null ? null : km(spot, { lat: e[2], lng: e[3] }) })).filter(x => x.d == null || x.d <= 30).sort((a, b) => (a.d == null ? 99 : a.d) - (b.d == null ? 99 : b.d));
        return near.length && (near[0].d != null || found.length === 1) ? near[0].e[0] : '';
      }
      return found.length === 1 ? found[0][0] : '';
    };
  }
  const NEAR_KM = 15, FAR_KM = 80;      // FAR_KM: beyond this, a matching town name is a different town
  const HOTEL_TYPES = new Set([204, 205, 206, 219]);      // hotels, motels, resorts, aparthotels
  const km = (a, b) => {
    if (![a.lat, a.lng, b.lat, b.lng].every(v => typeof v === 'number' && v !== 0)) return null;
    const R = Math.PI / 180, x = Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lng - a.lng) * R / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
  };

  /* ---------- demand: one property against its city or master city ---------- */
  const LOS = n => n <= 3 ? String(n) : n <= 7 ? '4-7' : n <= 14 ? '8-14' : '15+';
  const LEAD = d => d == null ? 'Unknown' : d <= 7 ? '0-7' : d <= 14 ? '8-14' : d <= 30 ? '15-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '90+';
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  function demand(data, propName, level) {
    const props = properties(data), me = props.get(propName);
    if (!me) return null;
    const sameStars = level.endsWith('*');
    if (sameStars) level = level.slice(0, -1);
    const area = level === 'mc' ? me.mc : me.city;
    if (!area) return null;
    const { max } = span(data), from = addDays(max, -364);
    const peers = new Set([...props.values()].filter(p => p.prop !== propName && p.country === me.country && (level === 'mc' ? p.mc : p.city) === area && (!sameStars || p.rating === me.rating)).map(p => p.prop));
    const recent = data.sales.filter(r => r.created >= from);
    const mineAll = recent.filter(r => r.prop === propName), restAll = recent.filter(r => peers.has(r.prop));
    const mine = mineAll.filter(r => !r.canc), rest = restAll.filter(r => !r.canc);
    const rnM = sum(mine, r => r.nights), rnR = sum(rest, r => r.nights);
    const rate = rows => rows.filter(r => r.eur > 0 && r.nights > 0).map(r => r.eur / r.nights);
    const adr = rows => { const x = rows.filter(r => r.eur > 0); const n = sum(x, r => r.nights); return n ? sum(x, r => r.eur) / n : null; };
    const DIMS = [['Source market', r => r.mkt], ['Client', r => r.client], ['Rate type', r => r.nr ? 'Non-refundable' : 'Flexible'], ['Meal basis', r => r.meal],
      ['Offer type', r => r.group], ['Length of stay (nights)', r => LOS(r.nights)], ['Lead time (days)', r => LEAD(r.lead)],
      ['Arrival day', r => r.ci ? new Date(ms(r.ci)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }) : 'Unknown'],
      ['Occupancy', r => r.pax], ['Channel', r => r.channel], ['Distribution type', r => r.dist]];
    const dims = [], missing = [];
    for (const [title, f] of DIMS) {
      const a = group(mine, f), b = group(rest, f);
      const rows = [...new Set([...a.keys(), ...b.keys()])].map(k => {
        const m = a.get(k) || [], o = b.get(k) || [];
        return { k, mine: sum(m, r => r.nights), rest: sum(o, r => r.nights), mineShare: rnM ? sum(m, r => r.nights) / rnM : 0, restShare: rnR ? sum(o, r => r.nights) / rnR : 0, mineAdr: adr(m), restAdr: adr(o), restLines: o.length, hotels: new Set(o.map(r => r.prop)).size };
      }).sort((x, y) => y.rest - x.rest || y.mine - x.mine);
      dims.push({ title, rows });
      for (const r of rows) if (r.restShare >= 0.05 && r.mineShare < r.restShare / 3 && r.k !== 'Unknown' && r.k !== 'No offer' && r.k !== 'Other promotion' && r.k !== RATE_ONLY && !(title === 'Client' && isInternal(r.k))) missing.push({ dim: title, ...r });
    }
    missing.sort((a, b) => b.restShare - a.restShare);
    const months = [...new Set(mine.concat(rest).map(r => r.ci.slice(0, 7)))].sort();
    const rates = months.map(m => { const a = mine.filter(r => r.ci.startsWith(m)), b = rest.filter(r => r.ci.startsWith(m)); return { month: m, mine: adr(a), rest: adr(b), restMedian: median(rate(b)), mineRn: sum(a, r => r.nights), restRn: sum(b, r => r.nights) }; });
    const cancRate = rows => { const n = sum(rows, r => r.nights); return n ? sum(rows.filter(r => r.canc), r => r.nights) / n : null; };
    const selling = new Set(rest.map(r => r.prop)).size;
    return {
      area, level, stars: sameStars ? me.rating : '', from, to: max, hotels: peers.size, selling,
      totals: { mineRn: rnM, restRn: rnR, avgHotelRn: selling ? rnR / selling : 0, mineAdr: adr(mine), restAdr: adr(rest), mineCanc: cancRate(mineAll), restCanc: cancRate(restAll) },
      dims, missing, rates
    };
  }

  /* ---------- cancellation exclusion plan (same rules as Cancellation Analysis) ---------- */
  const STAYS = [Infinity, 14, 10, 8, 7, 6, 5, 4, 3];
  const BUDGETS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
  function cancelBookings(data, scope) {
    const props = properties(data), { max } = span(data), m = new Map();
    for (const r of data.sales) {
      if (!r.id || !inScope(scope, props.get(r.prop))) continue;
      const b = m.get(r.id);
      if (b) { b.rooms++; b.cost += r.rawCost; if (r.canc) b.canc = true; continue; }
      m.set(r.id, { client: r.client, mkt: r.mkt, prop: r.prop, nights: r.nights, rooms: 1, cost: r.rawCost, curr: r.curr, canc: r.canc, nr: r.nr, ci: r.ci });
    }
    return [...m.values()].filter(b => b.ci <= max);      // arrived so far
  }
  function planScope(rows) {
    const A = { n: [], c: [], k: [], nt: [] };
    const mi = new Map(), ci = new Map(), li = new Map();
    let N = 0, C = 0, K = 0;
    const push = (map, key, i) => { let a = map.get(key); if (!a) map.set(key, a = []); a.push(i); };
    for (const r of rows) {
      if (isInternal(r.client)) continue;
      const n = r.nights * r.rooms, c = r.canc ? n : 0, k = !r.canc && r.curr === 'EUR' ? r.cost : 0;
      N += n; C += c; K += k;
      if (r.nr) continue;
      const i = A.n.length;
      A.n.push(n); A.c.push(c); A.k.push(k); A.nt.push(r.nights);
      push(mi, r.mkt, i); push(ci, r.mkt + '\u0001' + r.prop, i); push(li, r.client + '\u0001' + r.prop, i);
    }
    const stat = idx => { let n = 0, c = 0, k = 0; for (const i of idx) { n += A.n[i]; c += A.c[i]; k += A.k[i]; } return { n, c, k }; };
    const items = [];
    for (const [m, idx] of mi) items.push({ type: 'mkt', mkt: m, prop: '', idx, ...stat(idx) });
    for (const [type, map] of [['cell', ci], ['cli', li]]) for (const [key, idx] of map) { const [m, p] = key.split('\u0001'); items.push({ type, mkt: m, prop: p, idx, ...stat(idx) }); }
    return { A, N, C, K, items };
  }
  function greedyFor(S, L, cap, on) {
    const { A } = S, F = A.n.length, keep = new Uint8Array(F).fill(1);
    let N = S.N, C = S.C, lost = 0;
    const rm = idx => { let dn = 0, dc = 0, dk = 0; for (const i of idx) if (keep[i]) { keep[i] = 0; dn += A.n[i]; dc += A.c[i]; dk += A.k[i]; } N -= dn; C -= dc; lost += dk; };
    const free = on.mkt ? S.items.filter(x => x.type === 'mkt' && x.k === 0 && x.n > 0 && x.c === x.n) : [];
    const freeSet = new Set(free);
    for (const x of free) rm(x.idx);
    const stay = []; for (let i = 0; i < F; i++) if (A.nt[i] > L) stay.push(i);
    rm(stay);
    const base = { N, C, lost };
    const cand = S.items.filter(x => on[x.type] && !freeSet.has(x) && x.n > 0 && x.c / x.n >= 0.85);
    const picks = [], used = new Set(), limit = cap * S.K;
    while (picks.length < 600) {
      let best = null;
      for (const x of cand) {
        if (used.has(x)) continue;
        let dn = 0, dc = 0, dk = 0;
        for (const i of x.idx) if (keep[i]) { dn += A.n[i]; dc += A.c[i]; dk += A.k[i]; }
        if (dn < 1 || dc / dn < 0.85) continue;
        if (lost + dk > limit || N - dn <= 0) continue;
        const gain = C / N - (C - dc) / (N - dn);
        if (gain <= 0.0002) continue;
        const sc = gain / (dk + 300);
        if (!best || sc > best.sc) best = { sc, x };
      }
      if (!best) break;
      used.add(best.x); rm(best.x.idx);
      picks.push({ x: best.x, N, C, lost });
    }
    return { L, free, base, picks };
  }
  function computePlan(rows, on) {
    const S = planScope(rows);
    if (!S.A.n.length || !S.N) return null;
    return { S, runs: (on.stay ? STAYS : [Infinity]).map(L => greedyFor(S, L, BUDGETS[BUDGETS.length - 1] / 100, on)) };
  }
  function pickAt(P, budget) {
    const limit = budget * P.S.K + 1e-9;
    let best = null;
    for (const run of P.runs) {
      if (run.base.lost > limit) continue;
      let st = run.base, k = 0;
      for (const p of run.picks) { if (p.lost > limit) break; st = p; k++; }
      const rate = st.C / st.N;
      if (!best || rate < best.rate - 1e-9 || (Math.abs(rate - best.rate) <= 1e-9 && st.lost < best.st.lost)) best = { run, k, st, rate };
    }
    return best;
  }
  function planRules(P, sel) {
    if (!sel) return null;
    const picks = sel.run.picks.slice(0, sel.k).map(p => p.x);
    const of = t => picks.filter(x => x.type === t).sort((a, b) => b.n - a.n);
    return {
      maxStay: sel.run.L === Infinity ? null : sel.run.L,
      markets: [...sel.run.free, ...of('mkt')].sort((a, b) => b.n - a.n), cells: of('cell'), clients: of('cli'),
      today: P.S.C / P.S.N, rate: sel.rate, lost: sel.st.lost, lostShare: P.S.K ? sel.st.lost / P.S.K : 0
    };
  }

  /* ---------- price check dates: 5 x 2 nights, 3 x 1, 2 x 3 inside the next 120 days ---------- */
  function priceDates(today, rnd) {
    rnd = rnd || Math.random;
    const used = new Set(), out = [];
    for (const [nights, count] of [[2, 5], [1, 3], [3, 2]]) {
      for (let i = 0; i < count; i++) {
        let off; do { off = 1 + Math.floor(rnd() * 120); } while (used.has(off));
        used.add(off);
        out.push({ checkin: addDays(today, off), nights });
      }
    }
    return out.sort((a, b) => a.checkin.localeCompare(b.checkin));
  }
  const diffPct = (ours, market) => ours > 0 && market > 0 ? (ours - market) / market : null;

  root.AP = { positions, codeFinder, townKey, managed, directoryCountries, newTowns, HOTEL_TYPES, lost, classifyOffers, chainMatch, fixDates, detectKind, offerGroup, saleRow, inScope, properties, liveBasis, isLive, span, windows, availability, quiet, declining, clients, offerReport, prospectColumns, newHotels, demand, cancelBookings, computePlan, pickAt, planRules, priceDates, diffPct, addDays, BUDGETS };
})(typeof self !== 'undefined' ? self : globalThis);
