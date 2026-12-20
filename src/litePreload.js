// The only door between a Lite app's page and the PC. A page can call named actions and listen for events; nothing else.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sk', {
  call: (name, args) => ipcRenderer.invoke('x:call', String(name), args === undefined ? null : args),
  on: (fn) => { const h = (_e, ch, p) => { try { fn(ch, p); } catch {} }; ipcRenderer.on('x:event', h); return () => ipcRenderer.removeListener('x:event', h); },
  app: new URLSearchParams(location.search).get('app') || ''
});
