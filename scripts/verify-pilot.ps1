$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
$app = $null
$realtime = $null

try {
  @'
for (const [key, name] of [["DATABASE_URL", "catbuzz"], ["DATABASE_URL_TEST", "catbuzz_test"]]) {
  const url = new URL(process.env[key]);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/" + name) process.exit(1);
}
'@ | node.exe --env-file=.env.local --input-type=module
  if ($LASTEXITCODE -ne 0) { throw 'Pilot checks require the local CatBuzz databases.' }
  npm.cmd run infra:check
  if ($LASTEXITCODE -ne 0) { throw 'Local infrastructure is unavailable.' }
  $smtpPort = if ($env:CATBUZZ_SMTP_PORT) { $env:CATBUZZ_SMTP_PORT } else { '51025' }
  $mailUiPort = if ($env:CATBUZZ_MAIL_UI_PORT) { $env:CATBUZZ_MAIL_UI_PORT } else { '58025' }
  $redisPort = if ($env:CATBUZZ_REDIS_PORT) { $env:CATBUZZ_REDIS_PORT } else { '56379' }
  $mailpit = "http://127.0.0.1:$mailUiPort"
  try {
    Invoke-WebRequest -Uri "$mailpit/api/v1/messages?limit=1" -UseBasicParsing -TimeoutSec 5 | Out-Null
    $smtp = [Net.Sockets.TcpClient]::new()
    try {
      $connection = $smtp.ConnectAsync('127.0.0.1', [int]$smtpPort)
      if (!$connection.Wait(5000)) { throw 'SMTP connection timed out.' }
    }
    finally { $smtp.Dispose() }
  } catch {
    throw "Mailpit is unavailable. Check HTTP port $mailUiPort and SMTP port $smtpPort."
  }
  npm.cmd run check
  if ($LASTEXITCODE -ne 0) { throw 'Build or unit checks failed.' }
  npm.cmd run test:db
  if ($LASTEXITCODE -ne 0) { throw 'Database checks failed.' }

  # Keep browser OTP counters separate from development and database tests.
  $redisDb = $null
  foreach ($candidate in 15..2) {
    $count = docker compose exec -T redis redis-cli -n $candidate DBSIZE
    if ($LASTEXITCODE -ne 0) { throw 'Could not query local Redis.' }
    if ("$count".Trim() -eq '0') {
      $redisDb = $candidate
      break
    }
  }
  if ($null -eq $redisDb) { throw 'No empty local Redis database was available for browser tests.' }
  $env:REDIS_URL = "redis://127.0.0.1:$redisPort/$redisDb"
  $env:APP_ORIGIN = 'http://localhost:3110'
  $env:CATBUZZ_REALTIME_PORT = '3111'
  $env:CATBUZZ_REALTIME_URL = 'ws://localhost:3111'
  $env:CATBUZZ_TEST_BASE_URL = $env:APP_ORIGIN
  $env:CATBUZZ_TEST_MAILPIT = $mailpit
  $env:CATBUZZ_ENABLE_SAMPLES = '1'
  $env:CATBUZZ_TEST_LOCAL_POLL_CLOSE = '1'
  $env:EMAIL_SMTP_URL = "smtp://127.0.0.1:$smtpPort"

  $app = Start-Process node.exe -ArgumentList 'node_modules/next/dist/bin/next','start','-p','3110' -WindowStyle Hidden -PassThru
  $realtime = Start-Process node.exe -ArgumentList '--env-file=.env.local','--import','tsx','scripts/group-realtime.ts' -WindowStyle Hidden -PassThru
  $ready = $false
  foreach ($attempt in 1..25) {
    if ($app.HasExited -or $realtime.HasExited) { throw 'A pilot test server exited.' }
    try {
      Invoke-WebRequest -Uri "$env:APP_ORIGIN/sample" -UseBasicParsing -TimeoutSec 3 | Out-Null
      $tcp = [Net.Sockets.TcpClient]::new()
      try { $tcp.Connect('127.0.0.1', 3111) } finally { $tcp.Dispose() }
      $ready = $true
      break
    } catch { Start-Sleep -Seconds 1 }
  }
  if (!$ready) { throw 'Pilot test servers were not ready.' }

  npx.cmd playwright test --workers=2 --timeout=90000 --output=test-results/pilot-handoff
  if ($LASTEXITCODE -ne 0) { throw 'Browser acceptance checks failed.' }
} finally {
  if ($app -and !$app.HasExited) { Stop-Process -Id $app.Id }
  if ($realtime -and !$realtime.HasExited) { Stop-Process -Id $realtime.Id }
  Pop-Location
}
