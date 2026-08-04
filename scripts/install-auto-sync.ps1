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

function Install-StartupLauncher {
  $startup = [Environment]::GetFolderPath('Startup')
  $launcherPath = Join-Path $startup 'KeyanHu Website Auto Sync.cmd'
  $experimentCommand = Get-EncodedWatcherCommand -Path $ExperimentPath -ExpectedBranch 'experiment'
  $releaseCommand = Get-EncodedWatcherCommand -Path $ReleasePath -ExpectedBranch 'main'
  $lines = @(
    '@echo off',
    "start `"`" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $experimentCommand",
    "start `"`" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $releaseCommand"
  )
  [IO.File]::WriteAllLines($launcherPath, $lines, [Text.Encoding]::ASCII)

  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $experimentCommand
  )
  Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $releaseCommand
  )
  Write-Output "User startup launcher installed: $launcherPath"
}

try {
  Register-SyncTask -Name 'KeyanHu Website - Experiment Sync' -Path $ExperimentPath -ExpectedBranch 'experiment'
  Register-SyncTask -Name 'KeyanHu Website - Release Sync' -Path $ReleasePath -ExpectedBranch 'main'
  Write-Output 'Automatic sync tasks are installed and running.'
} catch {
  Write-Warning 'Scheduled tasks are unavailable; using the current-user Startup folder.'
  Install-StartupLauncher
}
