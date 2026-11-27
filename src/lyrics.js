// Lirik tersinkron (LRC) dari LRCLIB. Mencoba cocok persis dulu, lalu pencarian dengan durasi terdekat.
const UA = { 'User-Agent': 'LiveDesktop/1.0 (github.com/syahrulmaulidan0008-maker/live-desktop)' };
const RE = /\[(\d+):(\d+)(?:[.:](\d+))?\](.*)/g;

function parse(s) {
  const out = [];
  for (const m of String(s || '').matchAll(RE)) {
    const ms = m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0;
    const text = m[4].trim();
    if (text) out.push({ t: Number(m[1]) * 60000 + Number(m[2]) * 1000 + ms, s: text });
  }
  return out.sort((a, b) => a.t - b.t);
}

const cleanTitle = (s) => String(s || '')
  .replace(/\s*[\(\[][^)\]]*(feat|ft\.|with|remaster|live|version|edit|mix|official|lyric|video)[^)\]]*[\)\]]/ig, '')
  .replace(/\s*-\s*(\d{4}\s*)?(remaster(ed)?|single version|radio edit|live|mono|stereo|bonus track|official).*$/i, '')
  .replace(/\s{2,}/g, ' ').trim();
const cleanArtist = (s) => String(s || '').replace(/\s*-\s*topic$/i, '').split(/\s*(?:,|&|;| feat\.? | x )\s*/i)[0].trim();

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(9000) });
  return r.ok ? r.json() : null;
}

async function fetchLyrics(title, artist, durMs) {
  const t = cleanTitle(title), a = cleanArtist(artist), sec = Math.round((durMs || 0) / 1000);
  const q = (o) => new URLSearchParams(o).toString();
  const attempts = [
    () => getJson('https://lrclib.net/api/get?' + q({ track_name: title, artist_name: artist, ...(sec ? { duration: sec } : {}) })),
    () => (t !== title || a !== artist) ? getJson('https://lrclib.net/api/get?' + q({ track_name: t, artist_name: a, ...(sec ? { duration: sec } : {}) })) : null,
  ];
  for (const f of attempts) {
    try { const j = await f(); const l = parse(j?.syncedLyrics); if (l.length) return l; } catch {}
  }
  try {
    const list = await getJson('https://lrclib.net/api/search?' + q({ q: `${t} ${a}`.trim() }));
    const withSync = (Array.isArray(list) ? list : []).filter((x) => x.syncedLyrics);
    if (withSync.length) {
      withSync.sort((x, y) => Math.abs((x.duration || 0) - sec) - Math.abs((y.duration || 0) - sec));
      const best = withSync[0];
      if (!sec || Math.abs((best.duration || 0) - sec) <= 8) return parse(best.syncedLyrics);
    }
  } catch {}
  return [];
}
module.exports = { fetchLyrics, parse, cleanTitle };
