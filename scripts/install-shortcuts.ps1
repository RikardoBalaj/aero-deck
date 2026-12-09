# Adds an "Aero Deck" shortcut to your Desktop and to your Startup folder (so it opens when you sign in).
# Run with -Remove to take them away again.
param([switch]$Remove)

$app = Split-Path -Parent $PSScriptRoot
# Run from inside the Claude desktop app, AppData\Local is a private view that Explorer can't see.
# Point the shortcuts at the real folder under Packages\<app>\LocalCache instead.
$local = $env:LOCALAPPDATA
if ($app.StartsWith("$local\", 'OrdinalIgnoreCase') -and -not $app.StartsWith("$local\Packages\", 'OrdinalIgnoreCase')) {
  $rel = $app.Substring($local.Length + 1)
  $real = Get-ChildItem "$local\Packages" -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName "LocalCache\Local\$rel" } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($real) { $app = $real }
}
$electron = Join-Path $app 'node_modules\electron\dist\electron.exe'
$icon = Join-Path $app 'assets\aero-deck.ico'
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Aero Deck.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Startup')) 'Aero Deck.lnk')
)

if ($Remove) {
  foreach ($t in $targets) { if (Test-Path $t) { Remove-Item $t; "Removed $t" } }
  return
}

if (-not (Test-Path $electron)) { throw "Electron isn't installed yet. Run 'npm install' in $app first." }

$shell = New-Object -ComObject WScript.Shell
foreach ($t in $targets) {
  $s = $shell.CreateShortcut($t)
  $s.TargetPath = $electron
  $s.Arguments = "`"$app`""
  $s.WorkingDirectory = $app
  $s.IconLocation = $icon
  $s.Description = 'Aero Deck - Claude Code dashboard'
  $s.Save()
  "Created $t"
}
