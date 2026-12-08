const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  onState: fn => ipcRenderer.on('state', (_e, s) => fn(s)),
  onApprovals: fn => ipcRenderer.on('approvals', (_e, a) => fn(a)),
  decide: (id, action, payload) => ipcRenderer.invoke('decide', id, action, payload),
  win: cmd => ipcRenderer.send('win', cmd),
  openClaude: () => ipcRenderer.send('open-claude'),
  openSession: hostId => ipcRenderer.send('open-session', hostId),
  signin: () => ipcRenderer.send('signin'),
  setIcon: dataUrl => ipcRenderer.send('icon', dataUrl)
});
