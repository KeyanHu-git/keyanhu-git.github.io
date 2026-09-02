[CmdletBinding()]
param(
  [string]$ReleasePath = ''
)

$ErrorActionPreference = 'Stop'
$experimentPath = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (-not $ReleasePath) {
  $listedWorktrees = @(& git -C $experimentPath worktree list --porcelain)
  $candidatePath = ''
  foreach ($line in $listedWorktrees) {
    if ($line.StartsWith('worktree ')) {
      $candidatePath = $line.Substring(9)
    } elseif ($line -eq 'branch refs/heads/main' -and $candidatePath) {
      $ReleasePath = $candidatePath
      break
    }
  }

  if (-not $ReleasePath) {
    $ReleasePath = Join-Path (Split-Path $experimentPath -Parent) 'homepage-release'
  }
}
$ReleasePath = (Resolve-Path -LiteralPath $ReleasePath).Path

function Invoke-Checked {
  param([string]$Command, [string[]]$Arguments, [string]$WorkingDirectory)
  Push-Location $WorkingDirectory
  try {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "$Command failed with exit code $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

$experimentBranch = ((& git -C $experimentPath branch --show-current) -join '').Trim()
$releaseBranch = ((& git -C $ReleasePath branch --show-current) -join '').Trim()
if ($experimentBranch -ne 'experiment') { throw "Experiment worktree is on '$experimentBranch'." }
if ($releaseBranch -ne 'main') { throw "Release worktree is on '$releaseBranch'." }

# First make the experiment branch an atomic, remotely backed-up checkpoint.
& (Join-Path $PSScriptRoot 'auto-sync.ps1') -Branch experiment -Once
if ($LASTEXITCODE -ne 0) { throw 'Experiment sync failed.' }

Invoke-Checked -Command 'git' -Arguments @('fetch', 'origin') -WorkingDirectory $ReleasePath
Invoke-Checked -Command 'git' -Arguments @('merge', '--no-edit', 'experiment') -WorkingDirectory $ReleasePath
Invoke-Checked -Command 'npm.cmd' -Arguments @('ci') -WorkingDirectory $ReleasePath
Invoke-Checked -Command 'npm.cmd' -Arguments @('run', 'build') -WorkingDirectory $ReleasePath
Invoke-Checked -Command 'git' -Arguments @('push', 'origin', 'main') -WorkingDirectory $ReleasePath

Write-Output 'Release promoted: main is pushed and GitHub Pages deployment has started.'
