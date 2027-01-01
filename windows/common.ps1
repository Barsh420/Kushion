# Shared helpers for Kushion's Windows scripts.
$Root = Split-Path -Parent $PSScriptRoot
function Get-KushionPort {
  $cfg = Join-Path $Root 'config.json'
  if (Test-Path $cfg) {
    try { $p = (Get-Content $cfg -Raw | ConvertFrom-Json).port; if ($p) { return [int]$p } } catch { }
  }
  return 8420
}
