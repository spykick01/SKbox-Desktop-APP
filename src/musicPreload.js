// Preload for the hidden SKMusic player page: lets the page report what the YouTube player is doing.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('skplayer', { event: (n, d) => ipcRenderer.send('skmusic:player', n, d) });
