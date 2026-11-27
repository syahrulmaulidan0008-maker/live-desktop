const { app, BrowserWindow, ipcMain, powerSaveBlocker, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { Hub } = require('./src/hub');

if (!app.requestSingleInstanceLock()) app.quit();

let win, hub, cfg = {}, cfgFile;
const loadCfg = () => { try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch { cfg = {}; } };
const saveCfg = () => { try { fs.writeFileSync(cfgFile, JSON.stringify(cfg)); } catch {} };

async function createWindow() {
  const b = cfg.bounds || {};
  win = new BrowserWindow({
    useContentSize: true, width: b.width || 432, height: b.height || 768, x: b.x, y: b.y,
    minWidth: 300, minHeight: 540,
    frame: false, backgroundColor: '#0c0a12', title: 'Live Desktop',
    icon: path.join(__dirname, 'build', 'icon.png'),
    alwaysOnTop: !!cfg.onTop,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, contextIsolation: true },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  const keep = () => { cfg.bounds = win.getBounds(); saveCfg(); };
  win.on('resized', keep); win.on('moved', keep);
  await win.loadURL(`http://127.0.0.1:${hub.port}/?app=1`);
}

app.whenReady().then(async () => {
  cfgFile = path.join(app.getPath('userData'), 'config.json');
  loadCfg();
  powerSaveBlocker.start('prevent-display-sleep');     // layar tidak mati saat live
  hub = new Hub({ staticDir: path.join(__dirname, 'renderer'), config: { user: cfg.user || '', offset: cfg.offset || 0 }, onConfig: (c) => { cfg.user = c.user; cfg.offset = c.offset || 0; saveCfg(); } });
  await hub.start(8787);
  await createWindow();

  ipcMain.handle('app:state', () => ({ onTop: !!cfg.onTop, full: win.isFullScreen() }));
  ipcMain.on('win:minimize', () => win.minimize());
  ipcMain.on('win:close', () => app.quit());
  ipcMain.on('win:top', (_e, v) => { cfg.onTop = !!v; win.setAlwaysOnTop(!!v); saveCfg(); });
  ipcMain.on('win:full', () => win.setFullScreen(!win.isFullScreen()));
  ipcMain.on('win:ratio', () => {            // kembalikan ke rasio 9:16
    const h = Math.min(screen.getPrimaryDisplay().workAreaSize.height - 40, 960);
    win.setFullScreen(false); win.setSize(Math.round(h * 9 / 16), h);
  });
  ipcMain.on('open:url', (_e, u) => { if (/^https?:\/\//.test(u)) shell.openExternal(u); });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => hub?.stop());
