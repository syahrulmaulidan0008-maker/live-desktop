// Sampul cadangan dari internet (Deezer, lalu iTunes; keduanya tanpa API key).
// Dipakai hanya bila Windows (SMTC) tidak mengirim gambar sampul untuk lagu yang sedang diputar.
const { cleanTitle } = require('./lyrics');
const UA = { 'User-Agent': 'LiveDesktop/1.0 (github.com/syahrulmaulidan0008-maker/live-desktop)' };

const cleanArtist = (s) => String(s || '').replace(/\s*-\s*topic$/i, '').split(/\s*(?:,|&|;| feat\.? | x )\s*/i)[0].trim();
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Artis hasil pencarian harus cocok dengan artis lagu, supaya tidak menampilkan sampul lagu orang lain.
const sameArtist = (want, got) => { const w = norm(want), g = norm(got); return !w || !g || g.includes(w) || w.includes(g); };

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(9000) });
  return r.ok ? r.json() : null;
}
async function getImage(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(9000) });
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length > 500 ? buf.toString('base64') : null;
}

async function fromDeezer(title, artist) {
  const q = (artist ? `artist:"${artist.replace(/"/g, '')}" ` : '') + `track:"${title.replace(/"/g, '')}"`;
  const j = await getJson('https://api.deezer.com/search?limit=5&q=' + encodeURIComponent(q));
  const hit = (j?.data || []).find((x) => sameArtist(artist, x.artist?.name));
  const url = hit?.album?.cover_big || hit?.album?.cover_medium;
  return url ? getImage(url) : null;
}
async function fromItunes(title, artist) {
  const j = await getJson('https://itunes.apple.com/search?media=music&entity=song&limit=5&term=' + encodeURIComponent(`${artist} ${title}`.trim()));
  const hit = (j?.results || []).find((x) => sameArtist(artist, x.artistName));
  const url = hit?.artworkUrl100 && hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.');
  return url ? getImage(url) : null;
}

// Mengembalikan gambar base64 (JPEG) atau null.
async function fetchCover(title, artist) {
  const t = cleanTitle(title), a = cleanArtist(artist);
  if (!t) return null;
  for (const f of [fromDeezer, fromItunes]) {
    try { const b = await f(t, a); if (b) return b; } catch {}
  }
  return null;
}
module.exports = { fetchCover, sameArtist };
