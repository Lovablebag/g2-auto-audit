// Hotel directory for the Action Plan: every LiteAPI hotel in one city. Uses the same server key as Live Rates.
const PAGE = 1000, MAX = 4000;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.LITEAPI_KEY;
  if (!key) return res.status(500).json({ error: 'Rates key is not configured on the server.' });
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch (e) { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  const country = String((body && body.countryCode) || '').trim().toUpperCase();
  const city = String((body && body.cityName) || '').trim();
  if (country.length !== 2 || !city) return res.status(400).json({ error: 'A 2-letter country code and a city are required.' });

  try {
    const hotels = [], seen = new Set();
    let offset = 0, more = false;
    while (offset < MAX) {
      const url = new URL('https://api.liteapi.travel/v3.0/data/hotels');
      url.searchParams.set('countryCode', country);
      url.searchParams.set('cityName', city);
      url.searchParams.set('limit', String(PAGE));
      url.searchParams.set('offset', String(offset));
      const r = await fetch(url, { headers: { 'X-API-Key': key, 'Accept': 'application/json' } });
      if (!r.ok) throw new Error('LiteAPI ' + r.status);
      const json = await r.json();
      const page = Array.isArray(json.data) ? json.data : [];
      let added = 0;
      for (const h of page) {
        if (seen.has(h.id)) continue;
        seen.add(h.id); added++;
        hotels.push({ name: h.name, address: h.address, stars: h.stars || h.starRating || null, chain: h.chain, type: h.hotelTypeId,
          lat: h.latitude, lng: h.longitude, rating: h.rating, reviews: h.reviewCount });
      }
      offset += page.length;
      more = page.length === PAGE;
      if (!more || !added) break;
    }
    return res.status(200).json({ hotels, truncated: more && offset >= MAX });
  } catch (e) {
    return res.status(502).json({ error: e.message || 'LiteAPI request failed' });
  }
};
