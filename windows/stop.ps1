param([switch]$ForRestart)
. (Join-Path $PSScriptRoot 'common.ps1')
$port = Get-KushionPort
$connections = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
if (-not $connections) {
  if (-not $ForRestart) { Write-Host "No process is listening on Kushion port $port." }
  exit 0
}
$failed = $false
foreach ($processId in $connections) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
  if (-not $proc) { continue }
  $cmd = [string]$proc.CommandLine
  $isKushionNode = ($proc.Name -ieq 'node.exe' -and $cmd -match 'server\.js' -and ($cmd -match 'Kushion' -or [string]$proc.ExecutablePath -match 'Kushion'))
  if ($isKushionNode) {
    Write-Host "Stopping older Kushion server (PID $processId) using port $port..."
    Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
  } else {
    Write-Host "Port $port is occupied by PID $processId ($($proc.Name))."
    if ($cmd) { Write-Host "Command: $cmd" }
    Write-Host 'For safety, Kushion will not terminate an unrelated application.'
    $failed = $true
  }
}
if ($failed) { exit 1 }
for ($i=0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 250
  $stillListening = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if (-not $stillListening) { exit 0 }
}
Write-Host "Port $port is still occupied after stopping the older Kushion process."
exit 1
