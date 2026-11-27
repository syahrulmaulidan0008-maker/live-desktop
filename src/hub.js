// Server lokal: menyajikan tampilan (jendela aplikasi dan Browser Source OBS memakai halaman yang sama)
// dan menyiarkan lagu, lirik, posisi, serta komentar lewat WebSocket.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { Media } = require('./media');
const { Relay } = require('./relay');
const { fetchLyrics } = require('./lyrics');
const { fetchCover } = require('./cover');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const FONT_DIR = path.join(path.dirname(require.resolve('@fontsource-variable/bricolage-grotesque/package.json')), 'files');

class Hub {
  constructor({ staticDir, config, onConfig }) {
    this.staticDir = staticDir;
    this.config = config;
    this.onConfig = onConfig;
    this.track = null; this.cover = null; this.lyrics = null;
    this.pos = { pos: 0, playing: false, dur: 0 };
    this.status = { state: 'idle', text: 'Isi @username untuk menampilkan komentar' };
    this.misses = 0;
    this.diag = 'Menunggu pemutar musik…';
    this.watch = null;
    this.port = 0;
  }

  lanUrl() {
    for (const l of Object.values(os.networkInterfaces())) for (const n of l || []) if (n.family === 'IPv4' && !n.internal) return `http://${n.address}:${this.port}/?obs=1`;
    return '';
  }
  snapshot() {
    return { type: 'hello', config: { user: this.config.user || '', offset: this.config.offset || 0 }, diag: this.diag, obsUrl: `http://127.0.0.1:${this.port}/?obs=1`, status: this.status, track: this.track, cover: this.cover, lyrics: this.lyrics, pos: this.pos };
  }
  broadcast(m) {
    const s = JSON.stringify(m);
    this.wss?.clients.forEach((c) => c.readyState === 1 && c.send(s));
  }

  serve(req, res) {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    let file;
    if (p.startsWith('/fonts/')) file = path.join(FONT_DIR, path.basename(p));
    else file = path.join(this.staticDir, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
    if (!file.startsWith(this.staticDir) && !file.startsWith(FONT_DIR)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404); return res.end('Tidak ditemukan'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  }

  async start(port = 8787) {
    this.server = http.createServer((q, r) => this.serve(q, r));
    for (let i = 0; i < 20; i++) {
      try {
        await new Promise((ok, no) => { this.server.once('error', no); this.server.listen(port + i, '0.0.0.0', () => { this.server.off('error', no); ok(); }); });
        this.port = port + i; break;
      } catch (e) { if (e.code !== 'EADDRINUSE') throw e; }
    }
    if (!this.port) throw new Error('Tidak ada port kosong');

    this.wss = new WebSocketServer({ server: this.server, path: '/ws' });
    this.wss.on('connection', (ws) => {
      ws.on('error', () => {});
      ws.send(JSON.stringify(this.snapshot()));
      ws.on('message', (raw) => {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (m.type === 'setUser') {
          this.config.user = String(m.user || '').replace(/^@/, '').trim();
          this.onConfig?.(this.config);
          this.relay.setUser(this.config.user);
          this.broadcast({ type: 'config', config: { user: this.config.user, offset: this.config.offset || 0 } });
        }
        if (m.type === 'setOffset') {
          this.config.offset = Math.max(-10000, Math.min(10000, Number(m.ms) || 0));
          this.onConfig?.(this.config);
          this.broadcast({ type: 'config', config: { user: this.config.user, offset: this.config.offset } });
        }
      });
    });

    this.relay = new Relay();
    this.relay.on('status', (s) => { this.status = s; this.broadcast({ type: 'status', status: s }); });
    this.relay.on('comment', (c) => this.broadcast({ type: 'comment', ...c }));
    this.relay.setUser(this.config.user);

    this.media = new Media();
    this.media.on('update', (o) => this.onMedia(o));
    this.media.on('unsupported', () => this.setDiag('Pembaca lagu hanya tersedia di Windows'));
    this.media.start();
    return this.port;
  }

  setDiag(t) { if (t !== this.diag) { this.diag = t; this.broadcast({ type: 'diag', text: t }); } }

  appName(a = '') {
    if (/spotify/i.test(a)) return 'Spotify';
    if (/msedge|edge/i.test(a)) return 'Edge';
    if (/chrome/i.test(a)) return 'Chrome';
    if (/firefox/i.test(a)) return 'Firefox';
    if (/brave/i.test(a)) return 'Brave';
    if (/opera/i.test(a)) return 'Opera';
    return a.replace(/\.exe$/i, '') || 'pemutar';
  }

  onMedia(o) {
    if (!o.ok) {
      if (o.fatal) this.setDiag('Pembaca lagu gagal: ' + o.fatal);
      else if (o.err) this.setDiag('Galat saat membaca lagu: ' + o.err);
      else if (o.note) this.setDiag(`${this.appName(o.app)}: ${o.note}`);
      else if (o.sessions === 0) this.setDiag('Belum ada pemutar media terdeteksi. Putar lagu di Spotify atau YouTube Music.');
      if (++this.misses >= 3 && this.track) { this.track = null; this.cover = null; this.lyrics = null; this.broadcast({ type: 'track', track: null }); }
      return;
    }
    this.misses = 0;
    const t = Date.now(), key = `${o.title}|${o.artist}`;
    const changed = !this.track || this.track.key !== key;
    if (changed) {
      this.watch = { ms: 0, last: t, use: false, raw: -1, stuck: 0 };
      this.track = { key, title: o.title || 'Tanpa judul', artist: o.artist || '', album: o.album || '', app: o.app || '' };
      this.cover = null; this.coverFrom = ''; this.thumbNote = ''; this.lyrics = null;
      this.broadcast({ type: 'track', track: this.track });
      // Windows tidak selalu mengirim sampul (terutama dari browser). Bila 2,5 dtk kemudian masih kosong, cari di internet.
      clearTimeout(this.coverWait);
      this.coverWait = setTimeout(async () => {
        if (this.track?.key !== key || this.cover) return;
        const b = await fetchCover(o.title, o.artist).catch(() => null);
        if (b && this.track?.key === key && !this.cover) { this.cover = b; this.coverFrom = 'internet'; this.broadcast({ type: 'cover', key, data: b }); }
      }, 2500);
      fetchLyrics(o.title, o.artist, o.dur).then((lines) => {
        if (this.track?.key !== key) return;
        this.lyrics = lines;
        this.broadcast({ type: 'lyrics', key, lines });
      });
    }
    // media.js hanya mengirim thumb bila gambarnya berubah; browser sering memperbarui sampul setelah judul, jadi yang terbaru menang.
    if (o.thumb && o.thumb !== this.cover) { this.cover = o.thumb; this.coverFrom = 'pemutar'; this.broadcast({ type: 'cover', key, data: o.thumb }); }
    // Catatan sampul untuk diagnosis; hanya berubah bila tick ini benar-benar membaca sampul.
    if (o.thumb) this.thumbNote = '';
    else if (o.thumbErr) this.thumbNote = ' · sampul dari pemutar gagal dibaca: ' + String(o.thumbErr).slice(0, 90);
    else if (o.noThumb) this.thumbNote = ' · pemutar tidak mengirim sampul';

    // Beberapa halaman web tidak mengirim waktu lagu ke Windows: pakai stopwatch sendiri sejak lagu mulai.
    const w = this.watch;
    if (o.playing) w.ms += Math.min(t - w.last, 2000);
    w.last = t;
    w.stuck = o.playing && o.pos === w.raw ? w.stuck + 1 : 0; w.raw = o.pos;
    if (!w.use && (o.dur <= 0 || o.pos > o.dur + 3000 || (w.stuck >= 8 && w.ms > 5000))) w.use = true;
    this.pos = { pos: w.use ? w.ms : o.pos, playing: !!o.playing, dur: o.dur > 0 && o.pos <= o.dur + 3000 ? o.dur : 0 };
    this.broadcast({ type: 'pos', ...this.pos });
    this.setDiag(`Terbaca dari ${this.appName(o.app)}` + (w.use ? ' · waktu lagu diperkirakan (gunakan tombol penyesuaian lirik)' : ' · waktu lagu akurat') + (this.thumbNote || '') + (this.coverFrom === 'internet' ? ' · sampul dicari dari internet' : ''));
  }

  stop() { try { clearTimeout(this.coverWait); this.media?.stop(); this.relay?.stop(); this.wss?.close(); this.server?.close(); } catch {} }
}
module.exports = { Hub };
