<#
  push.ps1 - commit and publish Mythic Atlas to GitHub (served with GitHub Pages)

  Usage (from this folder, in PowerShell):
    .\push.ps1 "What changed"              commit + push
    .\push.ps1 "What changed" --bump       also bump the patch version (1.0.0 -> 1.0.1) and tag it
    .\push.ps1 "What changed" --minor      bump the minor version (1.0.3 -> 1.1.0)
    .\push.ps1 "What changed" --major      bump the major version (1.4.2 -> 2.0.0)

  First run only (optional):
    --repo <name>    repository name (default: mythic-atlas)
    --private        create a private repository (GitHub Pages on private repos needs a paid plan)

  Needs: git and the GitHub CLI (gh), signed in with "gh auth login".
  If PowerShell blocks the script, run:  powershell -ExecutionPolicy Bypass -File .\push.ps1 "message" --bump
#>
[CmdletBinding()]
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)

$ErrorActionPreference = 'Continue'   # native tools report errors through exit codes (checked by Run)
Set-Location -LiteralPath $PSScriptRoot

# ---------- arguments ----------
$Message = $null; $Bump = $null; $RepoName = 'mythic-atlas'; $Visibility = '--public'
for ($i = 0; $i -lt $Rest.Count; $i++) {
  $a = $Rest[$i]
  switch -Regex ($a) {
    '^--?bump$'    { $Bump = 'patch'; continue }
    '^--?patch$'   { $Bump = 'patch'; continue }
    '^--?minor$'   { $Bump = 'minor'; continue }
    '^--?major$'   { $Bump = 'major'; continue }
    '^--?private$' { $Visibility = '--private'; continue }
    '^--?repo$'    { $i++; $RepoName = $Rest[$i]; continue }
    default        { if ($null -eq $Message) { $Message = $a } else { $Message = "$Message $a" } }
  }
}
if ([string]::IsNullOrWhiteSpace($Message)) { $Message = 'Update Mythic Atlas' }

function Step($t) { Write-Host "`n>> $t" -ForegroundColor Yellow }
function Need($cmd, $hint) { if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Write-Host "$cmd was not found. $hint" -ForegroundColor Red; exit 1 } }
function Run { param([string]$exe, [string[]]$argv) & $exe @argv; if ($LASTEXITCODE -ne 0) { throw "$exe $($argv -join ' ') failed (exit $LASTEXITCODE)" } }

Need git 'Install it from https://git-scm.com/download/win'
Need gh  'Install it from https://cli.github.com/ (or: winget install GitHub.cli)'
& gh auth status *> $null
if ($LASTEXITCODE -ne 0) { Write-Host 'GitHub CLI is not signed in. Running "gh auth login"...' -ForegroundColor Yellow; & gh auth login; if ($LASTEXITCODE -ne 0) { exit 1 } }

# ---------- version ----------
$version = '1.0.0'
if (Test-Path VERSION) { $version = (Get-Content VERSION -Raw).Trim() }
if ($Bump) {
  $p = $version.Split('.') | ForEach-Object { [int]$_ }
  while ($p.Count -lt 3) { $p += 0 }
  switch ($Bump) { 'major' { $p[0]++; $p[1] = 0; $p[2] = 0 } 'minor' { $p[1]++; $p[2] = 0 } default { $p[2]++ } }
  $version = "$($p[0]).$($p[1]).$($p[2])"
  Step "Version bumped to $version"
}
Set-Content -Path VERSION -Value $version -Encoding ascii
Set-Content -Path js\version.js -Value "/* Written by push.ps1 when the version is bumped */`nwindow.MA_VERSION = '$version';" -Encoding ascii
if (-not (Test-Path .nojekyll)) { New-Item .nojekyll -ItemType File | Out-Null }   # serve files as-is on GitHub Pages
if (-not (Test-Path .gitignore)) { Set-Content .gitignore -Value "Thumbs.db`n.DS_Store`n*.tmp`nnode_modules/" -Encoding ascii }

# ---------- git ----------
if (-not (Test-Path .git)) {
  Step 'Creating the local git repository'
  Run git @('init', '-b', 'main')
}
if (-not (& git config user.name)) {
  $login = (& gh api user --jq .login)
  Run git @('config', 'user.name', $login)
  Run git @('config', 'user.email', "$login@users.noreply.github.com")
}
Step 'Committing'
Run git @('add', '-A')
& git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Run git @('commit', '-m', "$Message (v$version)") } else { Write-Host 'No file changes to commit.' }
if ($Bump) { & git tag -a "v$version" -m "$Message" 2>$null }

$branch = (& git rev-parse --abbrev-ref HEAD).Trim()
$hasOrigin = (& git remote) -contains 'origin'
if (-not $hasOrigin) {
  $owner = (& gh api user --jq .login).Trim()
  & gh repo view "$owner/$RepoName" *> $null
  if ($LASTEXITCODE -eq 0) {
    Step "Linking to existing repository $owner/$RepoName"
    Run git @('remote', 'add', 'origin', "https://github.com/$owner/$RepoName.git")
    Run git @('push', '-u', 'origin', $branch)
  } else {
    Step "Creating GitHub repository $owner/$RepoName ($($Visibility.TrimStart('-')))"
    Run gh @('repo', 'create', $RepoName, $Visibility, '--source', '.', '--remote', 'origin', '--push', '--description', 'Mythic Atlas - fantasy map maker for D&D')
  }
} else {
  Step "Pushing to $((& git remote get-url origin).Trim())"
  Run git @('push', '-u', 'origin', $branch)
}
if ($Bump) { & git push origin "v$version" 2>$null }

# ---------- GitHub Pages ----------
$slug = (& gh repo view --json nameWithOwner --jq .nameWithOwner).Trim()
& gh api "repos/$slug/pages" *> $null
if ($LASTEXITCODE -ne 0) {
  Step 'Switching on GitHub Pages'
  & gh api -X POST "repos/$slug/pages" -f "source[branch]=$branch" -f "source[path]=/" *> $null
  if ($LASTEXITCODE -ne 0) { Write-Host 'Could not switch on Pages automatically. In the repo on github.com: Settings > Pages > Deploy from a branch > main / (root).' -ForegroundColor Red }
}
$url = (& gh api "repos/$slug/pages" --jq .html_url 2>$null)
Write-Host ''
Write-Host "Done: v$version pushed to https://github.com/$slug" -ForegroundColor Green
if ($url) { Write-Host "Live site (allow a minute or two to rebuild): $url" -ForegroundColor Green }
