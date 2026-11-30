# Usage: powershell scripts/release.ps1   (after `npm run dist`; reads the version from package.json)
# Needs: gh auth login (once), dist\Murmur-Setup-<version>.exe, release-notes\<version>.md
$ErrorActionPreference = 'Stop'
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$exe = "dist\Murmur-Setup-$v.exe"; $notes = "release-notes\$v.md"
if (-not (Test-Path $exe)) { throw "Missing ${exe}: run npm run dist first" }
if (-not (Test-Path $notes)) { throw "Missing $notes" }
git push origin main
gh release create "v$v" $exe "$exe.blockmap" dist\latest.yml --title "Murmur $v" --notes-file $notes
