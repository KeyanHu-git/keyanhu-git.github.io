$ErrorActionPreference = 'Stop'

# The desktop workspace exposes this repository through a symbolic link with
# Chinese characters in its path. Vite's dependency optimizer can otherwise
# mix the link path with the canonical path and fail while generating its cache.
# Always launch the dev server from the repository's real directory.
$workspaceRoot = Get-Item -LiteralPath (Join-Path $PSScriptRoot '..') -Force
$target = @($workspaceRoot.Target) | Select-Object -First 1
$projectRoot = if ($target) { [string]$target } else { $workspaceRoot.FullName }
$viteEntry = Join-Path $projectRoot 'node_modules\vite\bin\vite.js'

if (-not (Test-Path -LiteralPath $viteEntry -PathType Leaf)) {
  throw "Vite entry was not found at $viteEntry. Run npm install first."
}

Set-Location -LiteralPath $projectRoot
& node $viteEntry @args
exit $LASTEXITCODE
