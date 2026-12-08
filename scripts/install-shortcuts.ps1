# Adds an "Aero Deck" shortcut to your Desktop and to your Startup folder (so it opens when you sign in).
# Run with -Remove to take them away again.
param([switch]$Remove)

$app = Split-Path -Parent $PSScriptRoot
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
