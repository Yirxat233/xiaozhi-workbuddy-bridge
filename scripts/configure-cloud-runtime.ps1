param(
  [string]$SecretsFile = '.runtime\cloud-deploy\secrets.env',
  [string]$BrokerUrl = 'mqtts://mqtt.example.com:8883'
)
$ErrorActionPreference = 'Stop'
$bridgeRoot = Split-Path $PSScriptRoot -Parent
$secretsPath = if ([IO.Path]::IsPathRooted($SecretsFile)) { $SecretsFile } else { Join-Path $bridgeRoot $SecretsFile }
if (-not (Test-Path -LiteralPath $secretsPath -PathType Leaf)) { throw "Secrets file not found: $secretsPath" }

$values = @{}
foreach ($line in Get-Content -LiteralPath $secretsPath) {
  if ($line -match '^([^#=]+)=(.*)$') { $values[$matches[1].Trim()] = $matches[2].Trim() }
}
foreach ($required in @('DEVICE_ID', 'DEVICE_USER', 'BRIDGE_USER', 'DEVICE_PASS', 'BRIDGE_PASS')) {
  if (-not $values[$required]) { throw "Missing $required in secrets file." }
}

$runtimeDirectory = Split-Path $secretsPath -Parent
$caPath = Join-Path $runtimeDirectory 'workbuddy-mqtt-ca.crt'
if (-not (Test-Path -LiteralPath $caPath -PathType Leaf)) { throw "CA certificate not found: $caPath" }
$bridgeConfig = [ordered]@{
  mqttUrl = $BrokerUrl
  deviceId = $values.DEVICE_ID
  username = $values.BRIDGE_USER
  password = $values.BRIDGE_PASS
  clientId = "workbuddy-bridge-$($values.DEVICE_ID)"
  caFile = 'workbuddy-mqtt-ca.crt'
}
$bridgeConfigPath = Join-Path $runtimeDirectory 'bridge.env.json'
$bridgeConfig | ConvertTo-Json | Set-Content -LiteralPath $bridgeConfigPath -Encoding utf8

& (Join-Path $bridgeRoot 'firmware\configure-workbuddy-cloud.ps1') `
  -Endpoint $BrokerUrl `
  -DeviceId $values.DEVICE_ID `
  -Username $values.DEVICE_USER `
  -Password $values.DEVICE_PASS `
  -ClientId "workbuddy-device-$($values.DEVICE_ID)" `
  -CaCertificate 'certs/workbuddy-mqtt-ca.pem'

Write-Output "Created ignored Bridge config: $bridgeConfigPath"
Write-Warning 'The generated files contain secrets. Keep them local.'
