$ErrorActionPreference = 'Stop'

$configPath = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path -LiteralPath $configPath)) { throw 'Missing tests/k6/.env.local.' }
foreach ($line in Get-Content -LiteralPath $configPath) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
    $parts = $trimmed -split '=', 2
    if ($parts.Count -ne 2) { throw 'Invalid .env.local line; expected KEY=value.' }
    $name = $parts[0].Trim()
    $value = $parts[1].Trim().Trim('"').Trim("'")
    if ($name -notmatch '^[A-Z][A-Z0-9_]*$') { throw 'Invalid environment variable name in .env.local.' }
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}
if ($env:TARGET_ENV -ne 'production' -or $env:ALLOW_PRODUCTION -ne 'YES') { throw 'Production authorization guard failed.' }
if ($env:VUS -ne '500') { throw 'This runner is scoped to exactly 500 logins.' }
if ($env:RUN_ID -notmatch '^(?!000000)\d{6}$') { throw 'Set a fresh six-digit RUN_ID.' }
if (-not $env:SUPABASE_URL -or -not $env:SUPABASE_ANON_KEY) { throw 'Set the Supabase URL and anon key locally.' }
if (-not $env:USER_FILE -or -not (Test-Path -LiteralPath $env:USER_FILE)) { throw 'The 500-account fixture path is missing or invalid.' }
if ([double]$env:START_STAGGER_SECONDS -lt 0.1 -or [double]$env:START_STAGGER_SECONDS -gt 60) { throw 'START_STAGGER_SECONDS is out of range.' }

$k6 = 'C:\Users\AkhilPachipala\k6-v2.4.0-windows-amd64\k6.exe'
if (-not (Test-Path -LiteralPath $k6)) { throw 'The expected k6 executable was not found.' }
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $repoRoot
try {
    & $k6 run --env "START_STAGGER_SECONDS=$env:START_STAGGER_SECONDS" (Join-Path $PSScriptRoot 'testera-500-login.js')
    $code = $LASTEXITCODE
}
finally { Pop-Location }
exit $code
