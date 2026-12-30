/* Excel layout of the Action Plan: an overview of what to do first, then one readable list per sheet. */
(function () {
  const NAVY = 'FF1F3A5F', PALE = 'FFF3F6FA', GREY = 'FF5F6B7A', LINE = 'FFD9DFE8', HILITE = 'FFFFF4D6';
  const FMT = { eur: '€#,##0', pct: '0%', int: '#,##0', diff: '+0%;-0%;0%' };
  const fill = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } });
  const under = { bottom: { style: 'thin', color: { argb: LINE } } };
  const WIDE = /property|hotel|client|substitute|next step|promotion|offer$|address|segment|most reviewed/i;

  // lines a wrapped text will need in a column of that width
  const lines = (v, width) => Math.max(1, Math.ceil(String(v ?? '').length / Math.max(1, width - 2)));

  function title(ws, text, note, span) {
    ws.getCell(1, 1).value = text; ws.getCell(1, 1).font = { bold: true, size: 16, color: { argb: NAVY } };
    ws.getRow(1).height = 24;
    ws.mergeCells(2, 1, 2, Math.max(2, span));
    const n = ws.getCell(2, 1); n.value = note; n.font = { color: { argb: GREY }, italic: true }; n.alignment = { wrapText: true, vertical: 'top' };
  }

  /* One table per sheet, so headers stay frozen and every column can be filtered and sorted. */
  function list(wb, name, heading, note, cols, rows, options) {
    const o = options || {};
    // columns with nothing in them only add noise
    cols = cols.filter(c => !rows.length || rows.some(r => { const v = c[1](r); return v != null && v !== ''; }));
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const widths = cols.map(c => {
      let longest = 0;
      for (const r of rows.slice(0, 400)) { const v = c[1](r); if (!c[2] && v != null) longest = Math.max(longest, String(v).length); }
      if (c[2]) return Math.max(12, Math.min(18, Math.ceil(c[0].length / 2) + 4));
      return Math.max(WIDE.test(c[0]) ? 24 : 11, Math.min(44, longest + 3));
    });
    widths.forEach((w, j) => ws.getColumn(j + 1).width = w);
    title(ws, heading, note, cols.length);
    const across = widths.reduce((a, b) => a + b, 0);
    ws.getRow(2).height = 16 * Math.min(4, lines(note, Math.min(across, 150)));
    const head = ws.getRow(3);
    cols.forEach((c, j) => { const x = head.getCell(j + 1); x.value = c[0]; x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = fill(NAVY); x.alignment = { wrapText: true, vertical: 'middle', horizontal: c[2] ? 'right' : 'left' }; });
    head.height = 32;
    rows.forEach((r, i) => {
      const row = ws.getRow(i + 4); let tall = 1;
      cols.forEach((c, j) => {
        const x = row.getCell(j + 1), v = c[1](r);
        x.value = v == null || v === '' ? null : v;
        if (c[2]) x.numFmt = FMT[c[2]] || FMT.int;
        x.alignment = { vertical: 'top', wrapText: !c[2], indent: c[2] ? 0 : 1 };
        x.border = under;
        if (i % 2) x.fill = fill(PALE);
        if (j === 0) x.font = { bold: true };
        if (o.highlight === c[0]) { x.fill = fill(HILITE); x.font = { bold: true }; }
        if ((c[2] === 'diff' && v > 0.1) || (c[0] === 'Change' && v < 0)) x.font = { color: { argb: 'FFB42318' }, bold: true };
        if (!c[2] && v != null) tall = Math.max(tall, lines(v, widths[j]));
      });
      if (tall > 1) row.height = 15 * Math.min(5, tall);
    });
    if (rows.length) {
      ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: cols.length } };
      for (const bar of o.bars || []) {
        const j = cols.findIndex(c => c[0] === bar);
        if (j >= 0) { const L = ws.getColumn(j + 1).letter; ws.addConditionalFormatting({ ref: L + '4:' + L + (3 + rows.length), rules: [{ type: 'dataBar', priority: 1, gradient: false, color: { argb: 'FF9DB8E0' }, cfvo: [{ type: 'num', value: 0 }, { type: 'max' }] }] }); }
      }
    } else { ws.mergeCells(4, 1, 4, Math.max(2, cols.length)); ws.getCell(4, 1).value = o.empty || 'Nothing to report with the current thresholds.'; }
    return ws;
  }

  // Order of the overview: recover what was sold before, then grow. What it means, where to start, which sheet.
  function actions(x) {
    const { R, cancel } = x, i = R.inc, out = [];
    const first = (arr, f) => (arr || []).slice(0, 3).map(f).join('\n');
    const n = v => Math.round(v).toLocaleString('en-US');
    const add = (id, sheet, what, start) => { const s = x.summary.find(y => y.id === id); if (s) out.push({ title: s.title, big: s.big, small: s.small, what, start, sheet }); };
    if (i.lost && R.lost) add('lost', 'Lost hotels', 'Hotels that sold on a direct contract and can no longer be sold, or soon cannot. Sign them again or sign a substitute.', first(R.lost, r => r.prop + ' (' + n(r.rn) + ' RN)'));
    if (i.declining) add('declining', 'Declining hotels', 'Hotels selling fewer room nights than before. Find out what changed with the clients that dropped.', first(R.declining.list, r => r.name + ' (−' + n(r.lostRn) + ' RN)'));
    if (i.clients) add('clients', 'Falling clients', 'Clients booking fewer room nights than before. Contact them, starting at the top.', first(R.clients.list, r => r.name + ' (−' + n(r.lostRn) + ' RN)'));
    if (i.quiet) add('quiet', 'Quiet hotels', 'Live hotels that sell very little. Each row says what our data suggests doing.', first(R.quiet, r => r.prop + ': ' + r.todo));
    if (i.cancel && cancel) add('cancel', 'Cancellations', 'Close the flexible rate where nearly everything is cancelled' + (cancel.maxStay ? ', and limit flexible stays to ' + cancel.maxStay + ' nights.' : '.'), first(x.closureRows(cancel).slice().sort((a, b) => b.n - a.n), r => r.who + (r.prop === 'All' ? '' : ' × ' + r.prop) + ' (' + n(r.c) + ' RN cancelled)'));
    if (i.offers) add('offers', 'Offers by kind', 'Which promotions sold best. Use it to decide what to propose to hotels.', first(R.offers.kinds, r => r.kind + ' (' + n(r.rn) + ' RN)'));
    if (i.sign && R.sign) add('sign', 'New hotels', 'Hotels you have not signed, listed first in the cities where you sell most.', first(R.sign.list.filter(r => !r.check), r => r.name + ' (' + r.city + ')'));
    if (i.avail && R.avail) add('avail', 'Availability by hotel', 'How often hotels are open for sale. The least open are listed first.', first(R.avail.perProp, r => r.prop + ' (' + Math.round(r.share * 100) + '% of days)'));
    if (i.demand && R.demand && R.demand.selling) add('demand', 'Demand gaps', 'What comparable hotels sell and this one barely does.', first(R.demand.missing, r => r.dim + ': ' + r.k));
    return out;
  }

  function overview(wb, x) {
    const ws = wb.addWorksheet('Overview', { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    const widths = [28, 18, 46, 60, 14];
    widths.forEach((w, j) => ws.getColumn(j + 1).width = w);
    title(ws, 'Action plan: ' + x.name, 'Prepared ' + x.today + '. Sales counted: Margin and Static contracts, plus Dynamic from HyperGuest or SynXis. RN = room nights.', 5);
    const head = ws.getRow(4);
    ['What to do', 'Size', 'What it means', 'Start with', 'Full list'].forEach((h, j) => { const c = head.getCell(j + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill(NAVY); c.alignment = { vertical: 'middle' }; });
    head.height = 22;
    actions(x).forEach((a, i) => {
      const row = ws.getRow(5 + i);
      row.getCell(1).value = (i + 1) + '. ' + a.title; row.getCell(1).font = { bold: true, size: 12 };
      row.getCell(2).value = { richText: [{ text: a.big + '\n', font: { bold: true, size: 14, color: { argb: NAVY } } }, { text: a.small, font: { size: 9, color: { argb: GREY } } }] };
      row.getCell(3).value = a.what;
      row.getCell(4).value = a.start;
      row.getCell(5).value = { text: 'Open list →', hyperlink: "#'" + a.sheet + "'!A1" }; row.getCell(5).font = { color: { argb: 'FF1D4ED8' }, underline: true };
      for (let j = 1; j <= 5; j++) { const c = row.getCell(j); c.alignment = { wrapText: true, vertical: 'top' }; c.border = under; }
      const startLines = a.start.split('\n').reduce((s, l) => s + lines(l, widths[3]), 0);
      row.height = 15 * Math.max(4, startLines, lines(a.what, widths[2]), 2 + lines(a.small, widths[1]) * 0.8) + 6;
    });
    if (x.R.note) { const c = ws.getCell(6 + actions(x).length, 1); ws.mergeCells(c.row, 1, c.row, 5); c.value = x.R.note; c.font = { color: { argb: GREY }, italic: true }; c.alignment = { wrapText: true }; }
  }

  function build(wb, x) {
    const { R, T, cancel } = x, i = R.inc;
    overview(wb, x);
    if (i.lost && R.lost) list(wb, 'Lost hotels', 'Re-sign or replace lost hotels', 'Sorted by room nights sold in the last 12 months. Substitutes are hotels you have not signed, closest match first.', T.lost, R.lost, { bars: ['RN 12m'] });
    if (i.declining) list(wb, 'Declining hotels', 'Win back declining hotels', x.periodNote(R.declining.w) + ' Sorted by room nights lost.', T.declining, R.declining.list, { bars: ['Lost RN'] });
    if (i.clients) list(wb, 'Falling clients', 'Recover falling clients', x.periodNote(R.clients.w) + ' Sorted by room nights lost.', T.drop('Client'), R.clients.list, { bars: ['Lost RN'] });
    if (i.quiet) list(wb, 'Quiet hotels', 'Wake up quiet hotels', 'Under ' + R.opts.quietRn + ' room nights in 12 months, closest to the limit first. Next step is the first cause found in this order: availability, never sold, rate 10% or more above its peers, no promotion, missing clients. Peers have the same stars and are within 2 km (5 km, then the city, when fewer than 5 qualify); rates are compared on the same meal basis and stay months, as the middle result across peers. These are our own booked rates, not live market prices.', T.quiet, R.quiet, { highlight: 'Next step', bars: ['Room nights 12m'] });
    if (i.cancel && cancel) {
      const s = cancel, pc = v => (v * 100).toFixed(1) + '%';
      list(wb, 'Cancellations', 'Reduce cancellations', 'Today ' + pc(s.today) + ' of room nights are cancelled; achievable ' + pc(s.rate) + ', giving up €' + Math.round(s.lost).toLocaleString('en-US') + '. Maximum flexible stay: ' + (s.maxStay ? s.maxStay + ' nights' : 'no limit') + '. Close the flexible rate for the rows below.',
        T.closures, x.closureRows(s).slice().sort((a, b) => b.c - a.c), { bars: ['Cancelled'] });
    }
    if (i.offers) {
      list(wb, 'Offers by kind', 'Offers that perform best', 'Booked ' + R.offers.from + ' to ' + R.offers.to + '. Opaque, Mobile and Non-refundable on their own are not ranked.', T.offerKinds(R.scope.type === 'property'), R.offers.kinds, { bars: ['Room nights'] });
      list(wb, 'Top offers', 'Top 30 offers by name', 'The individual offers that sold most room nights.', T.offerTop, R.offers.top, { bars: ['Room nights'] });
    }
    if (i.sign && R.sign) {
      list(wb, 'New hotels', 'Sign new hotels', 'Cities where you sell most come first, then by stars and number of reviews. Use the filters to pick a city or star rating. A Status starting with "Check" may be a hotel you already have.', T.sign, R.sign.list, { empty: 'No prospect hotels for this selection. Check in the page that the hotel directory loaded.' });
      if (R.towns.length) list(wb, 'New towns', 'Towns where you have no hotel yet', 'Sorted by the number of hotels available to sign.', T.towns, R.towns, { bars: ['Hotels to sign'] });
    }
    if (i.avail && R.avail) {
      list(wb, 'Availability by hotel', 'Days open per hotel', 'Next ' + R.avail.days + ' days, least open first.', T.perProp, R.avail.perProp, { bars: ['% of days open'] });
      list(wb, 'Availability by day', 'Hotels open each day', 'Share of hotels open for sale on each date.', T.daily, R.avail.daily, { bars: ['% open'] });
      if (R.avail.missing.length) list(wb, 'Not in availability', 'Live hotels missing from the availability report', 'These could not be checked.', [['Property', r => r.prop], ['City', r => r.city]], R.avail.missing);
    }
    if (i.demand && R.demand && R.demand.selling) {
      list(wb, 'Demand gaps', 'Gaps against ' + R.demand.area, 'Segments that are 5% or more of comparable hotels\' sales and barely appear here.', T.missing, R.demand.missing);
      list(wb, 'Demand rates', 'Rates booked by stay month', 'Our own bookings, not the whole market.', T.rates, R.demand.rates);
      list(wb, 'Demand detail', 'Every segment compared', 'Filter the Dimension column to look at one at a time.', [['Dimension', r => r.dim], ...T.dim], R.demand.dims.flatMap(d => d.rows.map(r => ({ dim: d.title, ...r }))));
    }
  }
  window.APX = { build };
})();
