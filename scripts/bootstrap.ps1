#requires -Version 5.1
# Bootstrap from an extracted Release ZIP into a stable install directory, then install the three modules.
param([string]$InstallDir = (Join-Path $env:LOCALAPPDATA "Programs\Antigravity-CN-Workbench"), [switch]$NoInstall)
$ErrorActionPreference = "Stop"
$Source = Split-Path -Parent $PSScriptRoot
$srcFull = (Resolve-Path -LiteralPath $Source).Path
$dstFull = [IO.Path]::GetFullPath($InstallDir)
if ($srcFull.TrimEnd("\") -ieq $dstFull.TrimEnd("\")) { Write-Host "Already running from install directory: $dstFull" } else {
    Write-Host "Installing toolbox files: $srcFull -> $dstFull"
    New-Item -ItemType Directory -Force -Path $dstFull | Out-Null
    foreach ($item in @(Get-ChildItem -LiteralPath $srcFull -Force)) {
        if ($item.Name -in @(".git", "state", "logs")) { continue }
        Copy-Item -LiteralPath $item.FullName -Destination $dstFull -Recurse -Force
    }
}
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw "Node.js >= 20 is required. Install Node.js and retry." }
$cli = Join-Path $dstFull "bin\antigravity-toolbox.mjs"
if ($NoInstall) { & $node.Source $cli status; exit $LASTEXITCODE }
Write-Host "Running unified install (snapshot -> agarmor -> localization -> region unlock -> verify)..."
& $node.Source $cli install @args
exit $LASTEXITCODE
