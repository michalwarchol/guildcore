import { contextBridge, ipcRenderer } from 'electron';

// The whole of what the page may ask of the system. apps/web/src/desktop.ts
// describes it for the web app.
contextBridge.exposeInMainWorld('guildcoreDesktop', {
  beginSteam: () => ipcRenderer.invoke('steam:begin'),
  openSteam: (url: string) => ipcRenderer.invoke('steam:open', url),
});
