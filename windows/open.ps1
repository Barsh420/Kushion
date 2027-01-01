. (Join-Path $PSScriptRoot 'common.ps1')
Start-Process ('http://localhost:' + (Get-KushionPort))
