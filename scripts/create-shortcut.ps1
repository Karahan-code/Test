<#
  Creates a "Test" shortcut on the Windows Desktop.

  Looks for the app in this order:
    1. -Target parameter
    2. Installed app:   %LOCALAPPDATA%\Programs\Test\Test.exe  (NSIS per-user install)
    3. Unpacked build:  <project>\release\win-unpacked\Test.exe  (npm run pack)
    4. Dev fallback:    node_modules\electron\dist\electron.exe "<project>"  (needs `npm run build` first)
#>
param(
  [string]$Target = "",
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$icon = Join-Path $root "build\icon.ico"
$arguments = ""
$workDir = $root

if ($Target -and (Test-Path $Target)) {
  $exe = (Resolve-Path $Target).Path
}
elseif (Test-Path (Join-Path $env:LOCALAPPDATA "Programs\Test\Test.exe")) {
  $exe = Join-Path $env:LOCALAPPDATA "Programs\Test\Test.exe"
}
elseif (Test-Path (Join-Path $root "release\win-unpacked\Test.exe")) {
  $exe = Join-Path $root "release\win-unpacked\Test.exe"
}
elseif ((Test-Path (Join-Path $root "node_modules\electron\dist\electron.exe")) -and (Test-Path (Join-Path $root "dist\index.html"))) {
  $exe = Join-Path $root "node_modules\electron\dist\electron.exe"
  $arguments = "`"$root`""
  Write-Host "No packaged build found - creating a shortcut to the dev build instead." -ForegroundColor Yellow
}
else {
  Write-Host "Could not find Test.exe. Run 'npm run pack' (or 'npm run dist' and install) first." -ForegroundColor Red
  exit 1
}

if ($exe -like "*\Test.exe") { $workDir = Split-Path -Parent $exe }

$desktop = if ($OutDir) { $OutDir } else { [Environment]::GetFolderPath("Desktop") }
New-Item -ItemType Directory -Force $desktop | Out-Null
$lnkPath = Join-Path $desktop "Test.lnk"
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = $exe
$lnk.Arguments = $arguments
$lnk.WorkingDirectory = $workDir
$lnk.Description = "Test - PDF quiz & exam app"
if ($exe -like "*\Test.exe") { $lnk.IconLocation = "$exe,0" }
elseif (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
$lnk.Save()

Write-Host "Desktop shortcut created: $lnkPath" -ForegroundColor Green
Write-Host "Target: $exe $arguments"
