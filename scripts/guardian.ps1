# Fenyan Jiuzhou local guardian (ASCII-only so Windows PowerShell 5.1 parses it reliably).
# Probes /api/health every IntervalSeconds and restarts only this project's production server if unhealthy.
param(
  [int]$Port = 8787,
  [string]$BindHost = '0.0.0.0',
  [string]$DataDir = '',
  [int]$IntervalSeconds = 15
)
$ErrorActionPreference = 'Continue'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $DataDir) { $DataDir = Join-Path $root 'data' }
$stateDir = Join-Path $root 'state'
New-Item -ItemType Directory -Force -Path $stateDir, $DataDir | Out-Null
$log = Join-Path $stateDir 'guardian.log'
$outLog = Join-Path $stateDir 'server.out.log'
$errLog = Join-Path $stateDir 'server.err.log'
$node = (Get-Command node -ErrorAction Stop).Source
$serverEntry = Join-Path $root 'dist\server\index.js'
if (-not (Test-Path -LiteralPath $serverEntry)) { throw "Production build not found: $serverEntry. Run npm run build first." }
function Write-Guardian([string]$Message) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Add-Content -LiteralPath $log -Value $line -Encoding utf8
}
function Test-Health {
  try {
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3 -ErrorAction Stop
    return [bool]$r.ok
  } catch { return $false }
}
Set-Content -LiteralPath (Join-Path $stateDir 'guardian.pid') -Value $PID -Encoding ascii
Write-Guardian "guardian started pid=$PID port=$Port host=$BindHost data=$DataDir"
while ($true) {
  if (-not (Test-Health)) {
    Write-Guardian 'health check failed; starting production server'
    $env:PORT = "$Port"; $env:HOST = $BindHost; $env:DATA_DIR = $DataDir
    try {
      $p = Start-Process -FilePath $node -ArgumentList @('dist/server/index.js') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
      Write-Guardian "spawned server pid=$($p.Id)"
      Start-Sleep -Seconds 3
      if (Test-Health) { Write-Guardian 'server health check passed' } else { Write-Guardian 'server not healthy yet; will retry next interval' }
    } catch { Write-Guardian "spawn failed: $($_.Exception.Message)" }
  }
  Start-Sleep -Seconds $IntervalSeconds
}
