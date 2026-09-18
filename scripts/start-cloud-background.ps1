param(
  [int]$Port = 8787,
  [string]$ConfigFile = '.runtime\cloud-deploy\bridge.env.json'
)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
$runtimeDirectory = Join-Path $bridgeRoot 'data\runtime'
$pidFile = Join-Path $runtimeDirectory 'bridge.pid'
$stdoutLog = Join-Path $runtimeDirectory 'bridge.stdout.log'
$stderrLog = Join-Path $runtimeDirectory 'bridge.stderr.log'
$healthUrl = "http://127.0.0.1:$Port/health"

try { Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2 | Out-Null; throw "Bridge is already running at http://127.0.0.1:$Port" } catch {
  if ($_.Exception.Message -like 'Bridge is already running*') { throw }
}
New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null
$arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f (Join-Path $PSScriptRoot 'start-cloud.ps1')), '-Port', [string]$Port, '-ConfigFile', ('"{0}"' -f $ConfigFile))
$process = Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -WorkingDirectory $bridgeRoot -WindowStyle Hidden -RedirectStandardOutput $stdoutLog -RedirectStandardError $stderrLog -PassThru
Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ascii
$deadline = (Get-Date).AddSeconds(20)
do {
  Start-Sleep -Milliseconds 250
  if ($process.HasExited) { throw "Bridge exited during startup. $(Get-Content -LiteralPath $stderrLog -Raw -ErrorAction SilentlyContinue)" }
  try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
    Write-Output "Cloud Bridge started in background (PID $($process.Id)): http://127.0.0.1:$Port"
    Write-Output "Device state: $($health.deviceState)"
    exit 0
  } catch { }
} while ((Get-Date) -lt $deadline)
throw "Bridge process started, but health did not become ready. Check $stderrLog"
