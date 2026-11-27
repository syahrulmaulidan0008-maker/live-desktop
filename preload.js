const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  state: () => ipcRenderer.invoke('app:state'),
  minimize: () => ipcRenderer.send('win:minimize'),
  close: () => ipcRenderer.send('win:close'),
  setTop: (v) => ipcRenderer.send('win:top', v),
  fullscreen: () => ipcRenderer.send('win:full'),
  ratio: () => ipcRenderer.send('win:ratio'),
  open: (u) => ipcRenderer.send('open:url', u),
});
