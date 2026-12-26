// Aero Deck – main process
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const collector = require('./collector');
const approvals = require('./approvals');

const W = 1024, H = 600;
let win = null, tray = null, quitting = false;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });

function targetDisplay() {
  const all = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();
  return all.find(d => d.id !== primary.id) || primary;
}

function placeWindow() {
  if (!win) return;
  const b = targetDisplay().bounds;
  win.setBounds({ x: b.x, y: b.y, width: Math.min(W, b.width), height: H });
}

function createWindow() {
  const b = targetDisplay().bounds;
  win = new BrowserWindow({
    x: b.x, y: b.y, width: Math.min(W, b.width), height: H,
    frame: false, transparent: false, roundedCorners: true, resizable: false, maximizable: false, fullscreenable: false,
    backgroundColor: '#0b62b8', title: 'Aero Deck', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: true }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { placeWindow(); win.showInactive(); });
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---- Spotify: snap it under the dashboard (retries while Spotify starts) ----
function snapSpotify(attempt = 0) {
  const b = targetDisplay().bounds;
  if (b.x === screen.getPrimaryDisplay().bounds.x && b.y === screen.getPrimaryDisplay().bounds.y) return;
  const ps = `
$sig='[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);';
Add-Type -MemberDefinition $sig -Name U -Namespace AeroDeck -ErrorAction SilentlyContinue
$p = Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { exit 3 }
[AeroDeck.U]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
[AeroDeck.U]::SetWindowPos($p.MainWindowHandle, [IntPtr]::Zero, ${b.x}, ${b.y + H}, ${Math.min(W, b.width)}, ${b.height - H}, 0x0044) | Out-Null`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true }, err => {
    if (err && err.code === 3 && attempt < 40) setTimeout(() => snapSpotify(attempt + 1), 3000);
  });
}

// ---- Tray ----
ipcMain.on('icon', (_e, dataUrl) => {
  const img = nativeImage.createFromDataURL(dataUrl);
  if (win) win.setIcon(img);
  if (!tray) {
    tray = new Tray(img.resize({ width: 16, height: 16 }));
    tray.setToolTip('Aero Deck');
    tray.on('click', () => { win.show(); placeWindow(); });
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Show Aero Deck', click: () => { win.show(); placeWindow(); } },
      { label: 'Snap Spotify below', click: () => snapSpotify() },
      { type: 'separator' },
      { label: 'Quit', click: () => { quitting = true; app.quit(); } }
    ]));
  }
});

ipcMain.on('win', (_e, cmd) => {
  if (!win) return;
  if (cmd === 'min') win.minimize();
  if (cmd === 'close') win.hide();
  if (cmd === 'snap') { placeWindow(); snapSpotify(); }
});
ipcMain.on('open-claude', () => {
  // Bring the Claude desktop app forward via its protocol handler.
  shell.openExternal('claude://').catch(() => {});
});
ipcMain.on('open-session', (_e, hostId) => {
  // Opens that session in the Claude desktop app (its own claude://code/continue link) so the user answers there.
  if (typeof hostId === 'string' && /^local_[A-Za-z0-9-]{1,64}$/.test(hostId))
    shell.openExternal(`claude://code/continue?session=${hostId}`).catch(() => {});
  else shell.openExternal('claude://').catch(() => {});
});
ipcMain.on('signin', () => {
  // Opens a terminal running the Claude CLI's own sign-in; the user approves it in their browser.
  // Verbatim, or Node escapes the quotes and `start` takes the window title for a program name.
  require('child_process').spawn('cmd.exe', ['/d /s /c "start "Claude sign-in" cmd.exe /k claude auth login"'],
    { cwd: require('os').homedir(), detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
});
ipcMain.handle('decide', (_e, id, action, payload) => approvals.decide(id, action, payload));

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

app.whenReady().then(() => {
  // Starts at login from the "Aero Deck" shortcut in the Startup folder; clear Electron's own Run-key entry so it never starts twice.
  app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: [path.resolve(__dirname), '--login-item'] });
  createWindow();
  const reveal = () => {
    if (!win) return;
    if (win.isMinimized()) win.restore(); else if (!win.isVisible()) win.showInactive();
    placeWindow(); win.flashFrame(true);
  };
  approvals.start({
    onChange: list => send('approvals', list),
    onNotify: n => collector.noteNotification(n),
    onNew: reveal
  });
  const seenNext = new Set();
  let firstState = true;
  collector.start(state => {
    // A new next-step question pops the deck up, like an approval does (not for ones already open at launch).
    let fresh = false;
    for (const s of state.sessions) if (s.nextStep && !seenNext.has(s.nextStep.key)) { seenNext.add(s.nextStep.key); fresh = true; }
    if (fresh && !firstState) reveal();
    firstState = false;
    send('state', state);
  });
  screen.on('display-added', placeWindow);
  screen.on('display-removed', placeWindow);
  setTimeout(() => snapSpotify(), 2500);
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {});
