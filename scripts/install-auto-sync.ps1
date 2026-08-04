[CmdletBinding()]
param(
  [string]$ExperimentPath = '',
  [string]$ReleasePath = ''
)

$ErrorActionPreference = 'Stop'
$defaultExperimentPath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (-not $ExperimentPath) { $ExperimentPath = $defaultExperimentPath }
if (-not $ReleasePath) {
  $ReleasePath = Join-Path (Split-Path $defaultExperimentPath -Parent) 'homepage-release'
}
$ExperimentPath = (Resolve-Path -LiteralPath $ExperimentPath).Path
$ReleasePath = (Resolve-Path -LiteralPath $ReleasePath).Path

function Assert-WorktreeBranch([string]$Path, [string]$Expected) {
  $actual = ((& git -C $Path branch --show-current) -join '').Trim()
  if ($LASTEXITCODE -ne 0 -or $actual -ne $Expected) {
    throw "Expected '$Path' to use branch '$Expected', found '$actual'."
  }
}

function Register-SyncTask([string]$Name, [string]$Path, [string]$ExpectedBranch) {
  Assert-WorktreeBranch -Path $Path -Expected $ExpectedBranch
  $scriptPath = Join-Path $Path 'scripts\auto-sync.ps1'
  $arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$scriptPath`" -Branch $ExpectedBranch"
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Days 3650)
  Register-ScheduledTask `
    -TaskName $Name `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "Build, commit, and sync Keyan Hu website branch '$ExpectedBranch'." `
    -Force | Out-Null
  Start-ScheduledTask -TaskName $Name
}

function Get-EncodedWatcherCommand([string]$Path, [string]$ExpectedBranch) {
  $scriptPath = Join-Path $Path 'scripts\auto-sync.ps1'
  $escapedPath = $scriptPath.Replace("'", "''")
  $command = "& '$escapedPath' -Branch '$ExpectedBranch'"
  return [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
}

function Install-UserRunLauncher {
  $experimentCommand = Get-EncodedWatcherCommand -Path $ExperimentPath -ExpectedBranch 'experiment'
  $releaseCommand = Get-EncodedWatcherCommand -Path $ReleasePath -ExpectedBranch 'main'
  $processLogRoot = Join-Path $env:LOCALAPPDATA 'KeyanHuWebsiteSync'
  New-Item -ItemType Directory -Force -Path $processLogRoot | Out-Null
  $experimentOut = Join-Path $processLogRoot 'experiment-watcher.out.log'
  $experimentError = Join-Path $processLogRoot 'experiment-watcher.error.log'
  $releaseOut = Join-Path $processLogRoot 'main-watcher.out.log'
  $releaseError = Join-Path $processLogRoot 'main-watcher.error.log'
  $escapedExperimentOut = $experimentOut.Replace("'", "''")
  $escapedExperimentError = $experimentError.Replace("'", "''")
  $escapedReleaseOut = $releaseOut.Replace("'", "''")
  $escapedReleaseError = $releaseError.Replace("'", "''")
  $bootstrap = @"
Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','$experimentCommand') -RedirectStandardOutput '$escapedExperimentOut' -RedirectStandardError '$escapedExperimentError'
Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','$releaseCommand') -RedirectStandardOutput '$escapedReleaseOut' -RedirectStandardError '$escapedReleaseError'
"@
  $encodedBootstrap = [Convert]::ToBase64String(
    [Text.Encoding]::Unicode.GetBytes($bootstrap)
  )
  $runCommand = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encodedBootstrap"
  $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  New-ItemProperty `
    -Path $runKey `
    -Name 'KeyanHuWebsiteAutoSync' `
    -Value $runCommand `
    -PropertyType String `
    -Force | Out-Null

  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $experimentCommand
  ) -RedirectStandardOutput $experimentOut -RedirectStandardError $experimentError
  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $releaseCommand
  ) -RedirectStandardOutput $releaseOut -RedirectStandardError $releaseError
  Write-Output 'Current-user login launcher installed and started.'
}

try {
  Register-SyncTask -Name 'KeyanHu Website - Experiment Sync' -Path $ExperimentPath -ExpectedBranch 'experiment'
  Register-SyncTask -Name 'KeyanHu Website - Release Sync' -Path $ReleasePath -ExpectedBranch 'main'
  Write-Output 'Automatic sync tasks are installed and running.'
} catch {
  Write-Warning 'Scheduled tasks are unavailable; using the current-user login launcher.'
  Install-UserRunLauncher
}
