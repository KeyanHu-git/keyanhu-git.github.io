[CmdletBinding()]
param(
  [ValidateSet('', 'experiment', 'main')]
  [string]$Branch = '',
  [ValidateRange(15, 600)]
  [int]$DebounceSeconds = 45,
  [switch]$Once
)

$ErrorActionPreference = 'Stop'
$worktree = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$Command,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )

  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Command failed with exit code $LASTEXITCODE"
  }
}

function Get-CurrentBranch {
  return ((& git -C $worktree branch --show-current) -join '').Trim()
}

if (-not $Branch) {
  $Branch = Get-CurrentBranch
}
if ($Branch -notin @('experiment', 'main')) {
  throw "Auto-sync only runs on experiment or main; current branch is '$Branch'."
}

$logRoot = Join-Path $env:LOCALAPPDATA 'KeyanHuWebsiteSync'
New-Item -ItemType Directory -Force -Path $logRoot | Out-Null
$logPath = Join-Path $logRoot "$Branch.log"

function Write-SyncLog([string]$Message) {
  $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  Add-Content -LiteralPath $logPath -Encoding UTF8 -Value "[$stamp] $Message"
}

function Get-WorktreeStatus {
  return ((& git -C $worktree status --porcelain=v1 --untracked-files=all) -join "`n").Trim()
}

function Sync-Worktree {
  $mutex = [System.Threading.Mutex]::new($false, 'Local\KeyanHuWebsiteGitSync')
  $acquired = $false
  try {
    $acquired = $mutex.WaitOne(0)
    if (-not $acquired) {
      Write-SyncLog 'Another website sync is active; deferring this pass.'
      return
    }

    $current = Get-CurrentBranch
    if ($current -ne $Branch) {
      throw "Expected branch '$Branch', found '$current'."
    }

    $status = Get-WorktreeStatus
    if ($status) {
      Write-SyncLog 'Stable edits detected; validating production build.'
      Push-Location $worktree
      try {
        Invoke-Checked -Command 'npm.cmd' -Arguments @('run', 'build')
      } finally {
        Pop-Location
      }

      Invoke-Checked -Command 'git' -Arguments @('-C', $worktree, 'add', '-A')
      & git -C $worktree diff --cached --quiet
      if ($LASTEXITCODE -ne 0) {
        $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
        Invoke-Checked -Command 'git' -Arguments @(
          '-C', $worktree, 'commit', '-m', "sync($Branch): $stamp"
        )
      }
    }

    Invoke-Checked -Command 'git' -Arguments @(
      '-C', $worktree, 'push', 'origin', $Branch
    )
    Write-SyncLog 'Remote branch is current.'
  } catch {
    Write-SyncLog "Sync failed: $($_.Exception.Message)"
    if ($Once) { throw }
  } finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
  }
}

if ($Once) {
  Sync-Worktree
  exit 0
}

$watcherMutex = [System.Threading.Mutex]::new(
  $false,
  "Local\KeyanHuWebsiteWatcher-$Branch"
)
if (-not $watcherMutex.WaitOne(0)) {
  Write-SyncLog "Watcher for '$Branch' is already running."
  $watcherMutex.Dispose()
  exit 0
}

Write-SyncLog "Watcher started for $worktree (debounce ${DebounceSeconds}s)."
$lastStatus = Get-WorktreeStatus
$stableSince = Get-Date
$lastCleanPush = [DateTime]::MinValue

while ($true) {
  Start-Sleep -Seconds 5
  try {
    if ((Get-CurrentBranch) -ne $Branch) { continue }
    $status = Get-WorktreeStatus
    if ($status -ne $lastStatus) {
      $lastStatus = $status
      $stableSince = Get-Date
      continue
    }

    $now = Get-Date
    if ($status -and ($now - $stableSince).TotalSeconds -ge $DebounceSeconds) {
      Sync-Worktree
      $lastStatus = Get-WorktreeStatus
      $stableSince = Get-Date
      $lastCleanPush = Get-Date
    } elseif (-not $status -and ($now - $lastCleanPush).TotalSeconds -ge 60) {
      # Also pushes commits made manually while the watcher was idle.
      Sync-Worktree
      $lastCleanPush = Get-Date
    }
  } catch {
    Write-SyncLog "Watcher pass failed: $($_.Exception.Message)"
    $stableSince = Get-Date
  }
}
