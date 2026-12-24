const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const origin = req.headers.get('origin');
  if (!origin || new URL(origin).host !== new URL(req.url).host) return json({ error: 'Same-site requests only.' }, 403);
  const key = process.env.GEOAPIFY_API_KEY || '';
  if (!key) return json({ error: 'Location search is not configured. You can still enter the address manually or select the map pin.' }, 503);
  const u = new URL(req.url), mode = u.searchParams.get('mode'); let endpoint;
  if (mode === 'autocomplete' || mode === 'search') {
    const q = (u.searchParams.get('q') || '').trim().slice(0, 180);
    if (q.length < 3) return json({ results: [] });
    endpoint = new URL(`https://api.geoapify.com/v1/geocode/${mode}`);
    endpoint.searchParams.set('text', q); endpoint.searchParams.set('filter', 'countrycode:in'); endpoint.searchParams.set('limit', mode === 'search' ? '1' : '5'); endpoint.searchParams.set('format', 'json');
  } else if (mode === 'reverse') {
    const lat = Number(u.searchParams.get('lat')), lon = Number(u.searchParams.get('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return json({ error: 'Invalid map coordinates.' }, 400);
    endpoint = new URL('https://api.geoapify.com/v1/geocode/reverse'); endpoint.searchParams.set('lat', String(lat)); endpoint.searchParams.set('lon', String(lon)); endpoint.searchParams.set('format', 'json');
  } else return json({ error: 'Unknown location lookup.' }, 400);
  endpoint.searchParams.set('apiKey', key);
  try {
    const response = await fetch(endpoint, { headers: { accept: 'application/json' } });
    if (!response.ok) return json({ error: 'Location service is temporarily unavailable.' }, 502);
    const data = await response.json();
    const results = (data.results || []).slice(0, 5).map(x => ({ lat: Number(x.lat), lon: Number(x.lon), formatted: String(x.formatted || x.address_line1 || '').slice(0, 300) })).filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lon));
    return json({ results });
  } catch { return json({ error: 'Location service is temporarily unavailable.' }, 502); }
};
