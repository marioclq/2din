# Dev loop: copy sources into Spicetify's folders, restart Spotify with the configured flags,
# wait until the extension reports "mounted". (Reloading the page over CDP breaks Spotify's React tree.)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$spice = Join-Path $env:APPDATA "spicetify"
Copy-Item -Force (Join-Path $root "Themes\VFD2DIN\user.css") (Join-Path $spice "Themes\VFD2DIN")
Copy-Item -Force (Join-Path $root "Themes\VFD2DIN\color.ini") (Join-Path $spice "Themes\VFD2DIN")
Copy-Item -Force (Join-Path $root "Extensions\vfd2din.js") (Join-Path $spice "Extensions")
spicetify -q -n refresh
if ($LASTEXITCODE -ne 0) { throw "dev-sync: spicetify theme refresh failed with exit code $LASTEXITCODE" }
spicetify -q -n -e refresh
if ($LASTEXITCODE -ne 0) { throw "dev-sync: spicetify extension refresh failed with exit code $LASTEXITCODE" }
spicetify -q restart

$cdp = Join-Path $PSScriptRoot "cdp.js"
$deadline = (Get-Date).AddSeconds(45)
do {
    Start-Sleep -Seconds 2
    $marker = node $cdp eval "document.documentElement.dataset.v2d" 2>$null
    if ($marker -eq '"error"') { throw "dev-sync: extension reported error (marker: $marker)" }
} while ($marker -ne '"mounted"' -and (Get-Date) -lt $deadline)
if ($marker -ne '"mounted"') { throw "dev-sync: extension did not report mounted within 45 s (last marker: $marker)" }
"mounted"
