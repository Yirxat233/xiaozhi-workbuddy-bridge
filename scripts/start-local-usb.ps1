param([int]$Port = 8787, [string]$DevicePort = 'COM5')
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $bridgeRoot
$env:BRIDGE_HOST = '127.0.0.1'
$env:BRIDGE_PORT = [string]$Port
$env:XIAOZHI_NOTIFIER = 'usb'
$env:XIAOZHI_USB_PORT = $DevicePort
$env:XIAOZHI_MCP_CREDENTIAL_FILE = Join-Path $bridgeRoot 'data\xiaozhi-mcp.dpapi'
$env:WORKBUDDY_ADAPTER = 'codebuddy'
$env:WORKBUDDY_CWD = $bridgeRoot
$env:WORKBUDDY_PROJECT_ROOTS = Join-Path $env:USERPROFILE 'WorkBuddy'
$env:WORKBUDDY_CONFIG_DIR = Join-Path $env:USERPROFILE '.workbuddy'
$env:WORKBUDDY_SESSION_ROOT = Join-Path $env:USERPROFILE '.workbuddy\projects'
$env:WORKBUDDY_STATE_FILE = Join-Path $bridgeRoot 'data\workbuddy-state.json'
$env:NOTIFICATION_QUEUE_FILE = Join-Path $bridgeRoot 'data\notification-queue.json'
$env:WORKBUDDY_TRANSPORT = 'auto'

if (-not $env:CODEBUDDY_CLI_SCRIPT -or -not (Test-Path -LiteralPath $env:CODEBUDDY_CLI_SCRIPT)) {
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
}
if (-not $env:CODEBUDDY_CLI_SCRIPT -or -not (Test-Path -LiteralPath $env:CODEBUDDY_CLI_SCRIPT)) {
  throw 'WorkBuddy CLI was not found. Set CODEBUDDY_CLI_SCRIPT to codebuddy.js.'
}

$localPythonPackages = Join-Path $bridgeRoot 'data\python-packages'
if (Test-Path -LiteralPath $localPythonPackages) {
  $env:XIAOZHI_PYTHON_PACKAGES = $localPythonPackages
}
if (-not $env:XIAOZHI_PYTHON) {
  $bundledPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
  if (Test-Path -LiteralPath $bundledPython) { $env:XIAOZHI_PYTHON = $bundledPython }
}
if (-not $env:FFMPEG_PATH) {
  $ffmpegCommand = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
  if ($null -ne $ffmpegCommand) { $env:FFMPEG_PATH = $ffmpegCommand.Source }
}

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if ($null -eq $nodeCommand) { throw 'Node.js 20 or newer was not found on PATH.' }
& $nodeCommand.Source (Join-Path $bridgeRoot 'dist\src\index.js')
exit $LASTEXITCODE
