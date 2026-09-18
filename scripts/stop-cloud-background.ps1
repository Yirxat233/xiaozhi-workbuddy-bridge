param([int]$Port = 8787)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
$pidFile = Join-Path $bridgeRoot 'data\runtime\bridge.pid'
$stopped = $false

$listeners = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
foreach ($listener in $listeners) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)" -ErrorAction SilentlyContinue
  if ($process.CommandLine -match 'dist[\\/]src[\\/]index\.js') {
    Stop-Process -Id $listener.OwningProcess -Force
    $stopped = $true
  }
}
if (Test-Path -LiteralPath $pidFile) {
  Remove-Item -LiteralPath $pidFile -Force
}
Write-Output $(if ($stopped) { 'WorkBuddy Bridge stopped.' } else { 'WorkBuddy Bridge is not running.' })
