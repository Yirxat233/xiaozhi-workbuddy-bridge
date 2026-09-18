param(
  [int]$Port = 8787,
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
$configFile = Join-Path $bridgeRoot '.runtime\cloud-deploy\bridge.env.json'
$caFile = Join-Path $bridgeRoot '.runtime\cloud-deploy\workbuddy-mqtt-ca.crt'
$entryFile = Join-Path $bridgeRoot 'dist\src\index.js'
$healthUrl = "http://127.0.0.1:$Port/health"
$consoleUrl = "http://127.0.0.1:$Port/"

foreach ($required in @($configFile, $caFile, $entryFile)) {
  if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
    throw "Release file is missing: $required. Extract the complete ZIP before starting."
  }
}

$bundledNode = Join-Path $bridgeRoot 'runtime\node\node.exe'
if (-not (Test-Path -LiteralPath $bundledNode) -and -not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
  throw 'Node.js was not found. The complete release should contain runtime\node\node.exe.'
}
$bundledFfmpeg = Join-Path $bridgeRoot 'runtime\ffmpeg\ffmpeg.exe'
if (-not (Test-Path -LiteralPath $bundledFfmpeg) -and -not (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue)) {
  throw 'FFmpeg was not found. The complete release should contain runtime\ffmpeg\ffmpeg.exe.'
}

$alreadyRunning = $false
try {
  $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
  $alreadyRunning = [bool]$health.ok
} catch { }

if ($alreadyRunning) {
  Write-Host "WorkBuddy Bridge is already running: $consoleUrl" -ForegroundColor Green
} else {
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File `
    (Join-Path $PSScriptRoot 'start-cloud-background.ps1') -Port $Port -ConfigFile $configFile
  if ($LASTEXITCODE -ne 0) {
    throw "Bridge startup failed with exit code $LASTEXITCODE. Check data\runtime\bridge.stderr.log."
  }
}

$health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5
Write-Host "Bridge:    online" -ForegroundColor Green
Write-Host "WorkBuddy: $($health.workbuddy.connected)"
Write-Host "MQTT:      $($health.notifier) / $($health.deviceState)"
Write-Host "Console:   $consoleUrl"
if (-not $NoBrowser) { Start-Process $consoleUrl }
