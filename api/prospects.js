// Hotel directory for the Action Plan: every LiteAPI hotel in a country, one page per call. Uses the same server key as Live Rates.
const PAGE = 5000;

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.LITEAPI_KEY;
  if (!key) return res.status(500).json({ error: 'Rates key is not configured on the server.' });
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch (e) { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  const country = String((body && body.countryCode) || '').trim().toUpperCase();
  const offset = Math.max(0, parseInt(body && body.offset, 10) || 0);
  if (country.length !== 2) return res.status(400).json({ error: 'A 2-letter country code is required.' });

  try {
    const url = new URL('https://api.liteapi.travel/v3.0/data/hotels');
    url.searchParams.set('countryCode', country);
    url.searchParams.set('limit', String(PAGE));
    url.searchParams.set('offset', String(offset));
    const r = await fetch(url, { headers: { 'X-API-Key': key, 'Accept': 'application/json' } });
    if (!r.ok) throw new Error('LiteAPI ' + r.status);
    const json = await r.json();
    const page = Array.isArray(json.data) ? json.data : [];
    const hotels = page.map(h => ({ id: h.id, name: h.name, city: h.city, address: h.address, stars: h.stars || h.starRating || null, chain: h.chain,
      type: h.hotelTypeId, lat: h.latitude, lng: h.longitude, rating: h.rating, reviews: h.reviewCount }));
    const total = Number(json.total) || null, end = offset + page.length;
    const more = page.length > 0 && (total ? end < total : page.length === PAGE);
    return res.status(200).json({ hotels, total, next: more ? end : null });
  } catch (e) {
    return res.status(502).json({ error: e.message || 'LiteAPI request failed' });
  }
};
