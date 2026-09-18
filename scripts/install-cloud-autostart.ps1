param(
  [int]$Port = 8787,
  [string]$ConfigFile = '.runtime\cloud-deploy\bridge.env.json'
)
$ErrorActionPreference = 'Stop'
$taskName = 'XiaozhiWorkBuddyBridge'
$runner = Join-Path $PSScriptRoot 'run-cloud-autostart.ps1'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$runner`" -Port $Port -ConfigFile `"$ConfigFile`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
  -Principal $principal -Settings $settings -Description 'Xiaozhi WorkBuddy MQTT/TLS Bridge' -Force | Out-Null
Write-Output "Installed MQTT/TLS logon task: $taskName"
