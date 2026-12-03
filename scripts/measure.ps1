param([string]$Root = (Split-Path -Parent $PSScriptRoot))
$files = @(
    "Themes\VFD2DIN\user.css",
    "Themes\VFD2DIN\color.ini",
    "Extensions\vfd2din.js"
)
$total = 0
foreach ($f in $files) {
    $path = Join-Path $Root $f
    if (-not (Test-Path $path)) { throw "measure: missing file $path" }
    $len = (Get-Item $path).Length
    $total += $len
    "{0,9} B  {1}" -f $len, $f
}
"{0,9} B  TOTAL" -f $total

$css = [IO.File]::ReadAllText((Join-Path $Root "Themes\VFD2DIN\user.css"))
"backdrop-filter : " + ([regex]::Matches($css, 'backdrop-filter')).Count
"blur(           : " + ([regex]::Matches($css, 'blur\(')).Count
"!important      : " + ([regex]::Matches($css, '!important')).Count
"text-shadow     : " + ([regex]::Matches($css, 'text-shadow')).Count
"@keyframes      : " + ([regex]::Matches($css, '@keyframes')).Count

$failures = @()
$cssLen = (Get-Item (Join-Path $Root "Themes\VFD2DIN\user.css")).Length
$jsLen = (Get-Item (Join-Path $Root "Extensions\vfd2din.js")).Length
if ($cssLen -gt 40960) { $failures += "Themes\VFD2DIN\user.css is $cssLen B, budget 40960 B" }
if ($jsLen -gt 40960) { $failures += "Extensions\vfd2din.js is $jsLen B, budget 40960 B" }
$js = [IO.File]::ReadAllText((Join-Path $Root "Extensions\vfd2din.js"))
foreach ($pair in @(@("Themes\VFD2DIN\user.css", $css), @("Extensions\vfd2din.js", $js))) {
    if ($pair[1] -match 'blur\(') { $failures += "$($pair[0]) contains blur(" }
    if ($pair[1] -match 'backdrop-filter') { $failures += "$($pair[0]) contains backdrop-filter" }
}
if ($failures.Count -gt 0) {
    $failures | ForEach-Object { Write-Host "BUDGET FAIL: $_" }
    exit 1
}
