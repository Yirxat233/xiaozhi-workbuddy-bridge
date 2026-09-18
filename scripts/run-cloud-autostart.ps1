param(
  [int]$Port = 8787,
  [string]$ConfigFile = '.runtime\cloud-deploy\bridge.env.json'
)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
$runtimeDirectory = Join-Path $bridgeRoot 'data\runtime'
$stdoutLog = Join-Path $runtimeDirectory 'bridge.stdout.log'
$stderrLog = Join-Path $runtimeDirectory 'bridge.stderr.log'
$foregroundScript = Join-Path $PSScriptRoot 'start-cloud.ps1'

New-Item -ItemType Directory -Path $runtimeDirectory -Force | Out-Null
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $foregroundScript -Port $Port -ConfigFile $ConfigFile `
  1>> $stdoutLog 2>> $stderrLog
exit $LASTEXITCODE
