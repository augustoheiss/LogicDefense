<#
.SYNOPSIS
  Heiss-Lab Games Suite — Git Worktree Manager (Mirrors VPS Modular Structure)
.EXAMPLE
  .\scripts\worktree-game.ps1 -Action create -Slug logic-defense -Branch feat/game-logic-defense-living-museum
  .\scripts\worktree-game.ps1 -Action list
  .\scripts\worktree-game.ps1 -Action remove -Slug logic-defense
#>
param(
  [ValidateSet('list', 'create', 'remove')]
  [string]$Action = 'list',
  [string]$Slug = '',
  [string]$Branch = '',
  [string]$BaseBranch = 'dev'
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (git rev-parse --show-toplevel).Trim()
$WorktreeBase = Join-Path (Split-Path -Parent $RepoRoot) 'LogicDefense-worktrees'

switch ($Action) {
  'list' {
    Write-Host "=== Heiss-Lab Active Git Worktrees ===" -ForegroundColor Cyan
    git -C $RepoRoot worktree list
    break
  }

  'create' {
    if (-not $Slug) { throw 'Specify -Slug (e.g. logic-ascension, logic-defense, platform-games-arcade).' }
    if (-not $Branch) { $Branch = "feat/game-$Slug" }
    $TargetDir = Join-Path $WorktreeBase "game-$Slug"
    if ($Slug -like 'platform-*') { $TargetDir = Join-Path $WorktreeBase $Slug }

    New-Item -ItemType Directory -Force -Path $WorktreeBase | Out-Null
    if (Test-Path $TargetDir) {
      Write-Host "Worktree already exists at: $TargetDir" -ForegroundColor Yellow
    } else {
      git -C $RepoRoot worktree add -b $Branch $TargetDir $BaseBranch
    }

    $SourceNodeModules = Join-Path $RepoRoot 'node_modules'
    $TargetNodeModules = Join-Path $TargetDir 'node_modules'
    if ((Test-Path $SourceNodeModules) -and -not (Test-Path $TargetNodeModules)) {
      cmd /c mklink /J "$TargetNodeModules" "$SourceNodeModules" | Out-Null
      Write-Host "Linked node_modules junction -> $TargetNodeModules" -ForegroundColor Green
    }

    Write-Host ""
    Write-Host "Worktree ready: $TargetDir (branch: $Branch)" -ForegroundColor Green
    Write-Host "Next: cd `"$TargetDir`"; npm run dev" -ForegroundColor Cyan
    break
  }

  'remove' {
    if (-not $Slug) { throw 'Specify -Slug to remove.' }
    $TargetDir = Join-Path $WorktreeBase "game-$Slug"
    if ($Slug -like 'platform-*') { $TargetDir = Join-Path $WorktreeBase $Slug }
    if (-not (Test-Path $TargetDir)) { throw "Worktree not found: $TargetDir" }

    $TargetNodeModules = Join-Path $TargetDir 'node_modules'
    if (Test-Path $TargetNodeModules) {
      cmd /c rmdir "$TargetNodeModules" | Out-Null
    }
    git -C $RepoRoot worktree remove $TargetDir
    Write-Host "Removed worktree: $TargetDir" -ForegroundColor Green
    break
  }
}
