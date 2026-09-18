param(
  [int]$Port = 8787,
  [string]$ConfigFile = '.runtime\cloud-deploy\bridge.env.json'
)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $bridgeRoot

$configPath = if ([IO.Path]::IsPathRooted($ConfigFile)) { $ConfigFile } else { Join-Path $bridgeRoot $ConfigFile }
if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) { throw "Cloud config not found: $configPath" }
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json

$env:BRIDGE_HOST = '127.0.0.1'
$env:BRIDGE_PORT = [string]$Port
$env:XIAOZHI_NOTIFIER = 'mqtt'
$env:WORKBUDDY_MQTT_URL = [string]$config.mqttUrl
$env:WORKBUDDY_DEVICE_ID = [string]$config.deviceId
$env:WORKBUDDY_MQTT_USERNAME = [string]$config.username
$env:WORKBUDDY_MQTT_PASSWORD = [string]$config.password
$env:WORKBUDDY_MQTT_CLIENT_ID = [string]$config.clientId
$env:WORKBUDDY_MQTT_CA_FILE = [IO.Path]::GetFullPath((Join-Path (Split-Path $configPath -Parent) ([string]$config.caFile)))
$env:XIAOZHI_MCP_CREDENTIAL_FILE = Join-Path $bridgeRoot 'data\xiaozhi-mcp.dpapi'
$env:WORKBUDDY_ADAPTER = 'codebuddy'
$env:WORKBUDDY_CWD = $bridgeRoot
$env:WORKBUDDY_PROJECT_ROOTS = Join-Path $env:USERPROFILE 'WorkBuddy'
$env:WORKBUDDY_CONFIG_DIR = Join-Path $env:USERPROFILE '.workbuddy'
$env:WORKBUDDY_SESSION_ROOT = Join-Path $env:USERPROFILE '.workbuddy\projects'
$env:WORKBUDDY_STATE_FILE = Join-Path $bridgeRoot 'data\workbuddy-state.json'
$env:NOTIFICATION_QUEUE_FILE = Join-Path $bridgeRoot 'data\notification-queue.json'
$env:WORKBUDDY_TRANSPORT = 'auto'
$bundledFfmpeg = Join-Path $bridgeRoot 'runtime\ffmpeg\ffmpeg.exe'
if (Test-Path -LiteralPath $bundledFfmpeg) {
  $env:FFMPEG_PATH = $bundledFfmpeg
} elseif (-not (Get-Command ffmpeg.exe -ErrorAction SilentlyContinue)) {
  throw 'FFmpeg was not found. Keep runtime\ffmpeg\ffmpeg.exe in the release package or install FFmpeg.'
}

$defaultCli = Join-Path $env:LOCALAPPDATA 'Programs\WorkBuddy\resources\app.asar.unpacked\cli\dist\codebuddy.js'
if (Test-Path -LiteralPath $defaultCli) {
  $env:CODEBUDDY_CLI_SCRIPT = $defaultCli
} else {
  $uninstallEntry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' `
    -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'WorkBuddy*' } | Select-Object -First 1
  if ($null -ne $uninstallEntry -and $uninstallEntry.DisplayIcon) {
    $workBuddyExe = ($uninstallEntry.DisplayIcon -replace ',\d+$', '').Trim('"')
    $env:CODEBUDDY_CLI_SCRIPT = Join-Path (Split-Path -Parent $workBuddyExe) `
      'resources\app.asar.unpacked\cli\dist\codebuddy.js'
  }
}
if (-not $env:CODEBUDDY_CLI_SCRIPT -or -not (Test-Path -LiteralPath $env:CODEBUDDY_CLI_SCRIPT)) {
  throw 'WorkBuddy CLI was not found. Set CODEBUDDY_CLI_SCRIPT to codebuddy.js.'
}

$bundledNode = Join-Path $bridgeRoot 'runtime\node\node.exe'
$nodeExecutable = if (Test-Path -LiteralPath $bundledNode) {
  $bundledNode
} else {
  (Get-Command node.exe -ErrorAction Stop).Source
}
& $nodeExecutable (Join-Path $bridgeRoot 'dist\src\index.js')
exit $LASTEXITCODE
