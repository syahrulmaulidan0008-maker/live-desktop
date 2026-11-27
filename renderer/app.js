(() => {
const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const desk = window.desktop;
document.body.classList.toggle('app', !!desk);
document.body.classList.toggle('obs', q.has('obs'));

const stage = $('#stage'), pill = $('#pill'), pillText = $('#pillText');
const titleEl = $('#title'), artistEl = $('#artist'), vinyl = $('#vinyl'), disc = $('#disc'), label = $('#label');
const coverImg = $('#coverImg'), lyr = $('#lyrics'), lyrIn = $('#lyrIn'), lyrNote = $('#lyrNote');
const box = $('#comments'), tCur = $('#tCur'), tEnd = $('#tEnd'), wave = $('#wave');
const albumEl = $('#album'), albWrap = $('#albWrap'), cntEl = $('#cnt'), diagEl = $('#diag'), oVal = $('#oVal');
const IDLE_HINT = 'Putar lagu di Spotify atau YouTube Music';
let diag = '', count = 0;

/* ================= koneksi ke hub lokal ================= */
let ws, cfg = { user: '' }, firstHello = true;
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (e) => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => setTimeout(connect, 1500);
  ws.onerror = () => ws.close();
}
const send = (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));

function onMsg(m) {
  switch (m.type) {
    case 'hello':
      cfg = m.config; $('#obsUrl').value = m.obsUrl; setStatus(m.status); setDiag(m.diag); showOffset();
      setTrack(m.track, true);
      if (m.cover) setCover(m.cover);
      if (m.lyrics) setLyrics(m.lyrics);
      if (m.pos) onPos(m.pos);
      if (firstHello && !cfg.user && desk) setTimeout(() => openSheet(), 700);
      firstHello = false; break;
    case 'config': if (m.config.user !== cfg.user) { count = 0; cntEl.textContent = '0'; } cfg = m.config; showOffset(); break;
    case 'diag': setDiag(m.text); break;
    case 'status': setStatus(m.status); break;
    case 'track': setTrack(m.track); break;
    case 'cover': setCover(m.data, m.key); break;
    case 'lyrics': setLyrics(m.lines); break;
    case 'pos': onPos(m); break;
    case 'comment': cntEl.textContent = fmtCount(++count); pending.push(m); if (pending.length > 8) pending.shift(); break;
  }
}

const fmtCount = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.', ',') + 'rb' : String(n));
function setDiag(t) {
  diag = t || ''; diagEl.textContent = diag || 'Menunggu pemutar musik…';
  if (!track) artistEl.textContent = /gagal|galat/i.test(diag) ? diag : IDLE_HINT;
}
function showOffset() { const ms = cfg.offset || 0; oVal.textContent = (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) / 1000).toFixed(1).replace('.', ',') + ' dtk'; }
function setStatus(s) { pill.dataset.state = s.state; pillText.textContent = s.text; }

/* ================= warna dari sampul ================= */
const DEF = { c1: '#ff5d8f', c2: '#6d35d6', c3: '#120820' };
const hsl = (h, s, l) => `hsl(${(h % 360 + 360) % 360} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function palette(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 40;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 40, 40);
    const px = x.getImageData(0, 0, 40, 40).data;
    const B = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    let ar = 0, ag = 0, ab = 0;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2]; ar += r; ag += g; ab += b;
      const [h, s, l] = rgb2hsl(r, g, b);
      if (l < .12 || l > .93) continue;
      const w = s * s * (1 - Math.abs(2 * l - 1)) + .01, k = B[Math.floor(h / 30) % 12];
      k.w += w; k.r += r * w; k.g += g * w; k.b += b * w;
    }
    const best = B.reduce((a, k) => (k.w > a.w ? k : a), B[0]);
    const n = px.length / 4;
    const [r, g, b] = best.w > 1.2 ? [best.r / best.w, best.g / best.w, best.b / best.w] : [ar / n, ag / n, ab / n];
    const [h, s, l] = rgb2hsl(r, g, b);
    const S = Math.min(.92, Math.max(s, .58)), L = Math.min(.58, Math.max(l, .46));   // jaga warna tetap hidup
    return { c1: hsl(h, S, L + .05), c2: hsl(h + 14, S * .95, L * .6), c3: hsl(h + 26, S * .75, .11) };
  } catch { return DEF; }
}

const bgs = [...document.querySelectorAll('.bg')];
let flip = 0;
async function setBackground(src, pal) {
  const el = bgs[flip ^= 1], other = bgs[flip ^ 1], img = el.querySelector('img');
  for (const k of ['c1', 'c2', 'c3']) el.style.setProperty('--' + k, pal[k]);
  img.src = src || '';
  if (src) { try { await img.decode(); } catch {} }
  el.classList.add('on'); other.classList.remove('on');
  for (const k of ['c1', 'c2', 'c3']) document.documentElement.style.setProperty('--' + k, pal[k]);
}
setBackground('', DEF);

/* ================= lagu + sampul ================= */
let track = null, coverTimer, curCover = '', coverSeq = 0;
function setTrack(t, instant) {
  clearTimeout(coverTimer);
  track = t;
  stage.classList.toggle('idle', !t);
  if (!t) {
    titleEl.textContent = 'Belum ada lagu';
    artistEl.textContent = /gagal|galat/i.test(diag) ? diag : IDLE_HINT; albWrap.classList.add('none');
    coverImg.classList.remove('in'); label.style.backgroundImage = ''; curCover = ''; coverSeq++;
    setLyrics(null, 'Lirik muncul di sini, ikut waktu lagu.');
    setBackground('', DEF); clock.playing = false; stage.classList.remove('playing');
    return;
  }
  titleEl.textContent = t.title; artistEl.textContent = t.artist || 'Artis tidak diketahui';
  albumEl.textContent = t.album || ''; albWrap.classList.toggle('none', !t.album || t.album === t.title);
  coverImg.classList.remove('in'); label.style.backgroundImage = ''; curCover = ''; coverSeq++;   // sampul lagu lama jangan tersisa di label piringan
  setLyrics(null, 'Mencari lirik…');
  vinyl.classList.remove('out');
  setTimeout(() => vinyl.classList.add('out'), instant ? 50 : 700);
  coverTimer = setTimeout(() => setBackground('', DEF), 5000);   // sampul tidak datang: pakai warna bawaan
}
const coverMime = (b) => (b.startsWith('iVBOR') ? 'image/png' : b.startsWith('UklGR') ? 'image/webp' : 'image/jpeg');
function setCover(b64, key) {
  if (!b64 || b64 === curCover) return;                      // gambar sama: tidak perlu diganti
  if (key && track && key !== track.key) return;             // sampul milik lagu lain
  const my = ++coverSeq, url = `data:${coverMime(b64)};base64,` + b64, im = new Image();
  im.onload = () => {
    if (my !== coverSeq) return;                             // sudah ganti lagu / ada sampul lebih baru
    clearTimeout(coverTimer); curCover = b64;
    coverImg.src = url; requestAnimationFrame(() => coverImg.classList.add('in'));
    label.style.backgroundImage = `url(${url})`;
    setBackground(url, palette(im));
  };
  im.src = url;
}

/* ================= waktu ================= */
const clock = { pos: 0, t0: 0, playing: false, dur: 0, init: false };
const now = () => performance.now();
const curPos = () => clock.pos + (clock.playing ? now() - clock.t0 : 0);
const lyricPos = () => curPos() + (cfg.offset || 0);
function onPos(p) {
  const pred = curPos();
  if (!clock.init || clock.playing !== p.playing || Math.abs(pred - p.pos) > 350) { clock.pos = p.pos; clock.t0 = now(); }
  clock.playing = p.playing; clock.dur = p.dur; clock.init = true;
  stage.classList.toggle('playing', p.playing);
}
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* ================= lirik ================= */
let lines = [], cur = -2;
function setLyrics(arr, note) {
  lyrIn.innerHTML = ''; lines = []; cur = -2;
  if (!arr || !arr.length) {
    lyrNote.textContent = note || (track ? 'Lirik tersinkron tidak ditemukan untuk lagu ini.' : '');
    lyrNote.classList.remove('hide'); lyrIn.style.transform = 'translateY(0)'; return;
  }
  lyrNote.classList.add('hide');
  const f = document.createDocumentFragment();
  arr.forEach((l, i) => {
    const el = document.createElement('div'); el.className = 'ln';
    const words = l.s.split(/\s+/), total = words.join(' ').length; let acc = 0;
    const spans = words.map((w) => {
      const s = document.createElement('span'); s.className = 'w'; s.textContent = w;
      const fr = acc / total; acc += w.length + 1; return { s, fr };
    });
    spans.forEach((x, k) => { el.appendChild(x.s); if (k < spans.length - 1) el.appendChild(document.createTextNode(' ')); });
    f.appendChild(el);
    lines.push({ t: l.t, text: l.s, el, words: spans, hit: -1 });
  });
  lyrIn.appendChild(f);
  paintLines(); place();
}
function findIdx(pos) {
  let lo = 0, hi = lines.length - 1, r = -1; const p = pos + 120;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= p) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
function paintLines() {
  lines.forEach((L, i) => {
    const d = i === cur ? 0 : i > cur ? i - cur : cur - i + .6;
    L.el.style.setProperty('--d', d);
    L.el.classList.toggle('on', i === cur);
    if (i !== cur) { L.hit = -1; L.words.forEach((w) => w.s.classList.remove('hit')); }
  });
}
function place() {
  if (!lines.length) return;
  const L = lines[Math.max(cur, 0)].el;
  lyrIn.style.transform = `translateY(${Math.round(lyr.clientHeight * .3 - (L.offsetTop + L.offsetHeight / 2))}px)`;
}
addEventListener('resize', place);

/* ================= gelombang audio (pola dari gambar referensi) ================= */
const PAT = [.31, .72, .58, .31, 1, .62, .48, .31, .48, .62, 1, .58, .31, .31];
const bars = Array.from({ length: 28 }, (_, i) => {
  const el = document.createElement('i'); wave.appendChild(el);
  return { el, base: PAT[i % PAT.length], sp: 2.2 + (i * 37 % 11) * .28, ph: i * 1.7, lit: false };
});
let lvl = 0;
function drawWave(t, pos) {
  lvl += ((clock.playing ? 1 : 0) - lvl) * .08;
  const frac = clock.dur > 0 ? Math.min(1, pos / clock.dur) : 1, sec = t / 1000;
  bars.forEach((b, i) => {
    const pulse = .5 + .5 * Math.sin(sec * b.sp + b.ph);
    b.el.style.transform = `scaleY(${(b.base * (.5 + lvl * .5 * (.35 + .65 * pulse))).toFixed(3)})`;
    const lit = (i + .5) / bars.length <= frac;
    if (lit !== b.lit) { b.lit = lit; b.el.classList.toggle('lit', lit); }
  });
}

/* ================= animasi per frame ================= */
let ang = 0, vel = 0, last = now(), lastSec = -1;
function frame() {
  const t = now(), dt = Math.min(.1, (t - last) / 1000); last = t;
  const pos = curPos(), lp = lyricPos();

  if (lines.length) {
    const idx = findIdx(lp);
    if (idx !== cur) { cur = idx; paintLines(); place(); }
    if (cur >= 0) {
      const L = lines[cur], nxt = lines[cur + 1];
      const span = Math.min((nxt ? nxt.t : L.t + 5000) - L.t, 700 + L.text.length * 95);
      const frac = (lp - L.t) / (span * .92);
      let n = 0; while (n < L.words.length && L.words[n].fr <= frac) n++;
      if (n !== L.hit) { L.words.forEach((w, k) => w.s.classList.toggle('hit', k < n)); L.hit = n; }
    }
  }

  const target = clock.playing ? 46 : 0;                       // derajat per detik, dengan inersia
  vel += (target - vel) * (1 - Math.exp(-dt * (clock.playing ? 1.8 : 1.1)));
  ang = (ang + vel * dt) % 360;
  disc.style.transform = `rotate(${ang.toFixed(2)}deg)`;

  drawWave(t, pos);
  const sec = Math.floor(pos / 1000);
  if (sec !== lastSec) { lastSec = sec; tCur.textContent = fmt(pos); tEnd.textContent = clock.dur > 0 ? fmt(clock.dur) : '--:--'; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ================= komentar ================= */
const pending = []; let lastShow = 0; const LIFE = 20000, MAX = 4, OPAC = [1, .86, .66, .44];
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

function makeCard(c) {
  const el = document.createElement('div'); el.className = 'card'; el.dataset.born = now();
  const av = document.createElement('div'); av.className = 'av';
  const initial = () => { av.textContent = (c.user || '?').trim().charAt(0).toUpperCase(); av.style.background = `linear-gradient(145deg,${hsl(hue(c.user), .7, .6)},${hsl(hue(c.user) + 40, .7, .42)})`; };
  if (c.avatar) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onerror = () => { av.innerHTML = ''; initial(); }; im.src = c.avatar; av.appendChild(im); } else initial();
  const who = document.createElement('div'); who.className = 'who';
  const b = document.createElement('b'); b.textContent = c.user;
  const s = document.createElement('span'); s.textContent = c.text;
  who.append(b, s); el.append(av, who); return el;
}
function show(c) {
  const el = makeCard(c);
  const olds = [...box.children].map((e) => [e, e.getBoundingClientRect().top]);
  box.appendChild(el);
  while (box.children.length > MAX) box.firstChild.remove();
  olds.forEach(([e, y]) => {                                    // kartu lama bergeser naik dengan pegas
    if (!e.isConnected) return;
    const d = y - e.getBoundingClientRect().top;
    if (d) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 640, easing: 'cubic-bezier(.34,1.35,.5,1)' });
  });
  el.animate([{ transform: 'translateY(70%) scale(.84)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 680, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  ages();
}
function ages() {
  const kids = [...box.children], t = now();
  kids.forEach((e, i) => {
    const age = t - Number(e.dataset.born), rank = kids.length - 1 - i;
    if (age > LIFE) { e.style.opacity = 0; setTimeout(() => e.remove(), 650); e.dataset.born = 1e15; return; }
    e.style.opacity = OPAC[Math.min(rank, OPAC.length - 1)];
  });
}
setInterval(() => {
  const gap = pending.length > 4 ? 380 : pending.length > 1 ? 600 : 850;
  if (pending.length && now() - lastShow >= gap) { show(pending.shift()); lastShow = now(); }
}, 120);
setInterval(ages, 500);

/* ================= pengaturan ================= */
const wrap = $('#sheetWrap'), userIn = $('#user');
function openSheet() { userIn.value = cfg.user || ''; wrap.hidden = false; setTimeout(() => userIn.focus(), 60); }
function closeSheet() { wrap.hidden = true; }
$('#pill').onclick = openSheet; $('#bGear').onclick = openSheet; $('#bDone').onclick = closeSheet; $('#scrim').onclick = closeSheet;
$('#sheet').onsubmit = (e) => { e.preventDefault(); send({ type: 'setUser', user: userIn.value }); closeSheet(); };
$('#bCopy').onclick = async () => {
  const b = $('#bCopy'); try { await navigator.clipboard.writeText($('#obsUrl').value); } catch { $('#obsUrl').select(); document.execCommand('copy'); }
  b.textContent = 'Tersalin'; setTimeout(() => (b.textContent = 'Salin'), 1400);
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'F11' && desk) { e.preventDefault(); desk.fullscreen(); }
});
if (desk) {
  desk.state().then((s) => $('#bPin').classList.toggle('on', s.onTop));
  $('#bPin').onclick = () => { const on = !$('#bPin').classList.contains('on'); $('#bPin').classList.toggle('on', on); desk.setTop(on); };
  $('#bMin').onclick = () => desk.minimize(); $('#bClose').onclick = () => desk.close();
  $('#bRatio').onclick = () => { desk.ratio(); closeSheet(); }; $('#bFull').onclick = () => { desk.fullscreen(); closeSheet(); };
}

setTimeout(() => vinyl.classList.add('out'), 500);
const bump = (d) => send({ type: 'setOffset', ms: (cfg.offset || 0) + d });
$('#oPlus').onclick = () => bump(500); $('#oMinus').onclick = () => bump(-500);

connect();
})();
