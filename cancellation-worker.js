/* Cancellation Analysis worker: stream Daily Creations CSVs and collapse them to one record per booking. */
importScripts('https://cdnjs.cloudflare.com/ajax/libs/PapaParse/5.4.1/papaparse.min.js');

self.onmessage = async (e) => {
  const { files } = e.data;
  const bookings = new Map();
  let total = 0, minC = '9999', maxC = '0000', noId = 0;
  for (let fi = 0; fi < files.length; fi++) {
    const f = files[fi];
    await new Promise((resolve, reject) => {
      Papa.parse(f, {
        header: true,
        skipEmptyLines: true,
        chunk: (res) => {
          for (const r of res.data) {
            total++;
            const id = (r['Booking ID'] || '').trim();
            if (!id) { noId++; continue; }
            const created = String(r['Created (UTC)'] || '').slice(0, 10);
            if (created.length === 10) { if (created < minC) minC = created; if (created > maxC) maxC = created; }
            const cancelled = (r['Status'] || '').trim() === 'Cancelled' ? 1 : 0;
            const cost = Number(r['Cost']) || 0;
            const b = bookings.get(id);
            if (b) {            // another room of the same booking
              b.rooms++; b.cost += cost; if (cancelled) b.canc = 1;
              continue;
            }
            const lead = r['Lead Time'] === '' || r['Lead Time'] == null ? null : Number(r['Lead Time']);
            bookings.set(id, {
              country: (r['Country'] || '').trim(),
              mc: (r['Master City'] || '').trim(),
              city: (r['City'] || '').trim(),
              prop: (r['Property'] || '').trim(),
              client: (r['Client Name'] || '').trim() || 'Unknown',
              mkt: (r['Source Market'] || '').trim() || 'Unknown',
              ci: String(r['Check-In'] || '').slice(0, 10),
              nights: Number(r['Nights']) || 0,
              rooms: 1,
              cost: cost,
              curr: (r['Curr'] || 'EUR').trim().toUpperCase(),
              canc: cancelled,
              lead: lead == null || isNaN(lead) ? null : lead,
              nr: (r['Non-Refundable'] || '').trim() === 'Yes' ? 1 : 0
            });
          }
          self.postMessage({ type: 'progress', total, pct: Math.min(99, Math.round((fi + 0.5) / files.length * 100)) });
        },
        complete: resolve,
        error: reject
      });
    });
  }
  self.postMessage({ type: 'done', rows: [...bookings.values()], total, minC, maxC, noId });
};
