/* Promo Geo Mail: pure logic (no DOM), used by promo.html. */
(function (root) {
  var MON = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  var ALIASES = { tripcom: ['tripcom', 'trippackage'] };

  function splitClients(text) {
    return String(text).split(/[,;\/+\n|\t]+/).map(function (x) { return x.trim(); }).filter(function (x) { return /[A-Za-z0-9]/.test(x); });
  }

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function matchClient(name, clients) {
    var tok = norm(String(name).replace(/\(.*?\)/g, ''));
    if (tok.length < 3) return [];
    var toks = ALIASES[tok] || [tok];
    return clients.filter(function (c) {
      var n = norm(c);
      return toks.some(function (t) { return n.indexOf(t) === 0 || (t.length >= 5 && n.indexOf(t) > -1); });
    });
  }

  function sixMonthsBefore(iso) {
    var t = new Date(iso + 'T00:00:00Z'), day = t.getUTCDate();
    t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() - 6);
    var last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(day, last));
    return t.toISOString().slice(0, 10);
  }

  /* bookings: confirmed only, {id, client, market, owner, country}; weeks: {start,end,clients:[...]} */
  function analyze(bookings, weeks, opt) {
    var out = [];
    weeks.forEach(function (w) {
      var want = new Set(w.clients), seen = new Set(), groups = new Map();
      bookings.forEach(function (b) {
        if (!want.has(b.client) || (b.id && seen.has(b.id))) return;
        seen.add(b.id);
        var owner = b.owner;
        if (!owner || !b.country) return;
        var k = owner + '\u0000' + b.country, g = groups.get(k);
        if (!g) groups.set(k, g = { owner: owner, country: b.country, n: 0, markets: new Map() });
        g.n++;
        if (b.market) g.markets.set(b.market, (g.markets.get(b.market) || 0) + 1);
      });
      groups.forEach(function (g) {
        if (g.n < opt.minVolume) return;
        var top = Array.from(g.markets).filter(function (x) { return x[1] >= opt.minMarket; })
          .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); }).slice(0, opt.maxMarkets);
        if (top.length) out.push({ owner: g.owner, country: g.country, n: g.n, markets: top.map(function (x) { return x[0]; }), start: w.start, end: w.end });
      });
    });
    return out.sort(function (a, b) { return a.owner.localeCompare(b.owner) || a.start.localeCompare(b.start) || b.n - a.n; });
  }

  function longRange(a, b) {
    var x = new Date(a + 'T00:00:00Z'), y = new Date(b + 'T00:00:00Z');
    var name = function (t) { var n = MON[t.getUTCMonth()]; return n[0].toUpperCase() + n.slice(1); };
    var tail = y.getUTCDate() + ' ' + name(y) + ' ' + y.getUTCFullYear();
    if (x.getUTCFullYear() !== y.getUTCFullYear()) return x.getUTCDate() + ' ' + name(x) + ' ' + x.getUTCFullYear() + ' – ' + tail;
    if (x.getUTCMonth() !== y.getUTCMonth()) return x.getUTCDate() + ' ' + name(x) + ' – ' + tail;
    return x.getUTCDate() + '–' + tail;
  }

  var api = { splitClients: splitClients, matchClient: matchClient, analyze: analyze, sixMonthsBefore: sixMonthsBefore, longRange: longRange };
  if (typeof module !== 'undefined') module.exports = api; else root.PromoCore = api;
})(this);
