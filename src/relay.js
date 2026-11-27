// Komentar TikTok Live. Satu koneksi, dengan sambung ulang otomatis dan jeda yang makin lama.
// Ketik "demo" sebagai username untuk komentar palsu (tes tampilan tanpa live).
const { EventEmitter } = require('events');
// tiktok-live-connector adalah ES Module: tidak bisa di-require() di Electron, harus import() dinamis
let lib;
const loadLib = () => (lib ||= import('tiktok-live-connector'));

const TEXT_KEYS = ['comment', 'content', 'text', 'message', 'msg'];
function pickText(d) {
  for (const k of TEXT_KEYS) if (typeof d?.[k] === 'string' && d[k].trim()) return d[k].trim();
  for (const [k, v] of Object.entries(d || {})) if (typeof v === 'string' && v.trim() && /comment|content|text|message|msg/i.test(k)) return v.trim();
  return '';
}
function pickName(d) {
  const u = d?.user || d?.sender || {};
  return u.nickname || u.uniqueId || u.displayId || d?.nickname || d?.uniqueId || 'penonton';
}
function pickAvatar(d) {
  const u = d?.user || d?.sender || {};
  const c = [u.profilePicture?.url?.[0], u.profilePictureUrl, u.avatarThumb?.urlList?.[0], u.avatarThumb?.url?.[0]];
  const url = c.find((x) => typeof x === 'string' && x.startsWith('http'));
  return url || '';
}

const DEMO_TEXT = ['lagunya enak banget 🔥', 'halo dari Bandung!', 'liriknya sinkron ya', 'putar lagi dong', 'siapa yang masih melek?', 'vinylnya keren', 'salam kenal kak', 'mantap suaranya'];

class Relay extends EventEmitter {
  constructor() { super(); this.user = ''; this.gen = 0; }

  status(state, text) { this.emit('status', { state, text }); }

  setUser(raw) {
    const user = String(raw || '').replace(/^@/, '').trim().toLowerCase();
    if (user === this.user) return;
    this.stop();
    this.user = user;
    if (!user) return this.status('idle', 'Isi @username untuk menampilkan komentar');
    this.gen++; this.fails = 0;
    this.connect(this.gen);
  }

  stop() {
    this.gen++;
    clearTimeout(this.retry); clearInterval(this.demoTimer);
    try { this.conn?.disconnect(); } catch {}
    this.conn = null; this.user = '';
  }

  retryIn(gen, ms) {
    if (gen !== this.gen) return;
    try { this.conn?.disconnect(); } catch {}
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.connect(gen), ms);
  }

  async connect(gen) {
    if (gen !== this.gen) return;
    const user = this.user;
    if (user === 'demo') {
      let n = 0;
      this.status('live', 'Mode demo: komentar palsu');
      this.demoTimer = setInterval(() => this.emit('comment', { user: 'penonton' + (n % 6 + 1), text: DEMO_TEXT[n++ % DEMO_TEXT.length], avatar: '' }), 2600);
      return;
    }
    this.status('connecting', `Menghubungkan ke @${user}…`);
    let TikTokLiveConnection, WebcastEvent, ControlEvent;
    try { ({ TikTokLiveConnection, WebcastEvent, ControlEvent } = await loadLib()); }
    catch (e) { this.status('error', 'Pustaka TikTok gagal dimuat: ' + String(e?.message || e).slice(0, 80)); return; }
    if (gen !== this.gen) return;
    const key = process.env.SIGN_API_KEY;
    const conn = (this.conn = new TikTokLiveConnection(user, key ? { signApiKey: key } : {}));
    conn.on(WebcastEvent.CHAT, (d) => {
      const text = pickText(d);
      if (!text) return;
      this.emit('comment', { user: pickName(d), text, avatar: pickAvatar(d) });
    });
    conn.on(WebcastEvent.STREAM_END, () => { this.status('wait', `Live @${user} berakhir, menunggu live lagi…`); this.retryIn(gen, 15000); });
    conn.on(ControlEvent.DISCONNECTED, () => {
      if (gen !== this.gen || this.conn !== conn) return;
      this.status('connecting', 'Koneksi terputus, menyambung ulang…');
      this.retryIn(gen, 5000);
    });
    conn.on(ControlEvent.ERROR, () => {});
    try {
      await conn.connect();
      if (gen !== this.gen) return;
      this.fails = 0;
      this.status('live', `Tersambung ke live @${user}`);
    } catch (e) {
      if (gen !== this.gen) return;
      const msg = String(e?.message || e);
      this.fails++;
      this.status(/offline|not live/i.test((e?.name || '') + msg) ? 'wait' : 'error',
        /offline|not live/i.test((e?.name || '') + msg) ? `@${user} belum live, mencoba lagi…` : 'Gagal ke TikTok: ' + msg.slice(0, 80));
      this.retryIn(gen, Math.min(8000 * this.fails, 60000));
    }
  }
}
module.exports = { Relay };
